CREATE OR REPLACE FUNCTION public.wa_next_service_shift(_at timestamptz)
 RETURNS timestamptz
 LANGUAGE sql
 IMMUTABLE
 SET search_path = public
AS $$
 SELECT (
   date_trunc('day', _at AT TIME ZONE 'America/Sao_Paulo') +
   CASE
     WHEN (_at AT TIME ZONE 'America/Sao_Paulo')::time < time '09:00' THEN interval '9 hours'
     WHEN (_at AT TIME ZONE 'America/Sao_Paulo')::time < time '18:00' THEN interval '18 hours'
     ELSE interval '1 day 9 hours'
   END
 ) AT TIME ZONE 'America/Sao_Paulo';
$$;

CREATE OR REPLACE FUNCTION public.wa_service_return_window(_target timestamptz, _inbound timestamptz, _now timestamptz)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path = public
AS $$
 SELECT coalesce(
   _now >= _target
   AND _now < _inbound + interval '24 hours'
   AND _inbound <= _now
   AND _now < (
     _target + CASE
       WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time = time '09:00' THEN interval '5 hours 20 minutes'
       WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time = time '08:00' THEN interval '6 hours 20 minutes'
       WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time = time '18:00' THEN interval '4 hours 10 minutes'
       ELSE interval '6 hours 10 minutes'
     END
   ),
   false
 );
$$;

CREATE OR REPLACE FUNCTION public.wa_capture_service_return()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
 s public.whatsapp_settings;
 t time;
 first_shift timestamptz;
 second_shift timestamptz;
BEGIN
 IF NEW.last_inbound_at IS NULL THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
   IF NEW.last_inbound_at IS NOT DISTINCT FROM OLD.last_inbound_at THEN RETURN NEW; END IF;
 END IF;
 IF NEW.last_inbound_at < now() - interval '24 hours'
    OR NEW.last_inbound_at > now() + interval '1 minute'
    OR NEW.assigned_to IS NOT NULL
    OR NEW.automation_paused THEN
   RETURN NEW;
 END IF;
 SELECT * INTO s FROM public.whatsapp_settings WHERE id = 1;
 IF NOT coalesce(s.auto_reply_enabled, false) THEN RETURN NEW; END IF;
 t := (NEW.last_inbound_at AT TIME ZONE 'America/Sao_Paulo')::time;
 IF NOT coalesce((s.business->>'stockExhausted')::boolean, false) AND t >= time '08:00' AND t < time '22:10' THEN
   RETURN NEW;
 END IF;

 first_shift := public.wa_next_service_shift(NEW.last_inbound_at);
 INSERT INTO public.whatsapp_service_returns(phone, inbound_at, target_shift)
 VALUES (NEW.phone, NEW.last_inbound_at, first_shift)
 ON CONFLICT (phone, target_shift) DO UPDATE
   SET inbound_at = greatest(whatsapp_service_returns.inbound_at, EXCLUDED.inbound_at)
   WHERE whatsapp_service_returns.state = 'pending';

 second_shift := public.wa_next_service_shift(first_shift);
 IF second_shift < NEW.last_inbound_at + interval '24 hours' THEN
   INSERT INTO public.whatsapp_service_returns(phone, inbound_at, target_shift)
   VALUES (NEW.phone, NEW.last_inbound_at, second_shift)
   ON CONFLICT (phone, target_shift) DO UPDATE
     SET inbound_at = greatest(whatsapp_service_returns.inbound_at, EXCLUDED.inbound_at)
     WHERE whatsapp_service_returns.state = 'pending';
 END IF;

 RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.wa_service_return_allowed(_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path = public
AS $function$
 SELECT coalesce(EXISTS(
   SELECT 1
   FROM public.whatsapp_service_returns r
   JOIN public.whatsapp_conversations c ON c.phone = r.phone
   CROSS JOIN public.whatsapp_settings s
   WHERE r.id = _id
     AND s.id = 1
     AND r.state IN ('pending', 'queued')
     AND public.wa_service_return_window(r.target_shift, r.inbound_at, now())
     AND s.auto_reply_enabled
     AND s.account_state = 'ok'
     AND NOT coalesce((s.business->>'stockExhausted')::boolean, false)
     AND NOT coalesce((s.business->>'circuitPaused')::boolean, false)
     AND NOT c.automation_paused
     AND c.assigned_to IS NULL
     AND c.attendance_status <> 'finished'
     AND c.last_inbound_at = r.inbound_at
     AND NOT EXISTS(
       SELECT 1
       FROM public.whatsapp_order_requests q
       WHERE q.phone = r.phone
         AND (
           q.status = 'awaiting_acceptance'
           OR (
             q.status = 'accepted'
             AND EXISTS(
               SELECT 1
               FROM public.pdv_state p
               CROSS JOIN LATERAL jsonb_array_elements(p.data->'orders') o
               WHERE p.id = 1
                 AND o->>'id' = q.order_id
                 AND coalesce(o->>'status', '') NOT IN ('entregue', 'retirado', 'cancelado')
             )
           )
         )
     )
     AND NOT EXISTS(
       SELECT 1
       FROM public.whatsapp_messages m
       LEFT JOIN public.whatsapp_jobs j ON j.id::text = m.reply_to AND j.phone = m.phone AND j.kind = 'text'
       WHERE m.phone = r.phone
         AND m.direction = 'out'
         AND m.created_at >= r.inbound_at
         AND m.status IN ('accepted', 'sent', 'delivered', 'read')
         AND m.wa_message_id IS NOT NULL
         AND m.reply_to IS DISTINCT FROM r.job_id::text
         AND NOT public.wa_is_stock_closure_reply(m.source, m.body, j.dedup_key, coalesce((j.payload->>'automatic') = 'true', false))
         AND NOT (
           m.source = 'auto'
           AND coalesce((j.payload->>'automatic') = 'true', false)
           AND (coalesce(j.dedup_key, '') LIKE 'service-return:%' OR coalesce(j.dedup_key, '') LIKE 'return-2026-12-27-morning:%')
         )
     )
 ), false);
$function$;

CREATE OR REPLACE FUNCTION public.wa_prepare_service_returns()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $$
DECLARE
 r public.whatsapp_service_returns;
 jid uuid;
 n integer = 0;
 s public.whatsapp_settings;
 shift_kind text;
 msg text;
BEGIN
 IF NOT pg_try_advisory_xact_lock(742029) THEN RETURN 0; END IF;
 SELECT * INTO s FROM public.whatsapp_settings WHERE id = 1;
 IF s.id IS NULL
    OR NOT s.auto_reply_enabled
    OR s.account_state <> 'ok'
    OR coalesce((s.business->>'stockExhausted')::boolean, false)
    OR coalesce((s.business->>'circuitPaused')::boolean, false) THEN
   RETURN 0;
 END IF;
 FOR r IN
   SELECT *
   FROM public.whatsapp_service_returns
   WHERE state = 'pending' AND target_shift <= now()
   ORDER BY target_shift, id
   FOR UPDATE SKIP LOCKED
   LIMIT 100
 LOOP
   IF NOT public.wa_service_return_allowed(r.id) THEN
     UPDATE public.whatsapp_service_returns SET state = 'skipped' WHERE id = r.id;
     CONTINUE;
   END IF;
   shift_kind := CASE
     WHEN (r.target_shift AT TIME ZONE 'America/Sao_Paulo')::time < time '15:00' THEN 'morning'
     ELSE 'evening'
   END;
   msg := CASE
     WHEN shift_kind = 'morning' THEN E'Bom dia, {{primeiro_nome}}! Tudo bem? 😊\n\nOntem não consegui te atender e fiquei te devendo esse atendimento. Passei aqui pra te avisar que hoje já estamos funcionando com nossa marmita de churrasco por apenas R$ 19,90!\n\nComo acaba rapidinho, quis te avisar logo cedo pra você conseguir garantir a sua hoje. ❤️\n\n👉 https://ultraconnectbrasa.com.br/marmita-do-dia'
     ELSE E'Oi, {{primeiro_nome}}! Tudo bem? 😊\n\nOntem tivemos uma demanda muito alta e não consegui te atender. Me desculpa por isso!\n\nPassei aqui pra te avisar que hoje já estamos funcionando com nossos espetinhos na brasa, hambúrgueres artesanais e acompanhamentos.\n\nQuis te avisar com antecedência pra você conseguir garantir seu pedido hoje. Vamos preparar tudo com muito carinho pra você! ❤️\n\n👉 https://ultraconnectbrasa.com.br/cardapio'
   END;
   INSERT INTO public.whatsapp_jobs(dedup_key, phone, kind, payload)
   VALUES (
     'service-return:' || r.id,
     r.phone,
     'text',
     jsonb_build_object('automatic', true, 'serviceReturnId', r.id, 'shift', shift_kind, 'text', msg)
   )
   ON CONFLICT (dedup_key) DO NOTHING;
   SELECT id INTO jid FROM public.whatsapp_jobs WHERE dedup_key = 'service-return:' || r.id;
   IF jid IS NULL THEN RAISE EXCEPTION 'Não foi possível reservar o retorno'; END IF;
   UPDATE public.whatsapp_service_returns SET state = 'queued', job_id = jid WHERE id = r.id;
   n := n + 1;
 END LOOP;
 DELETE FROM public.whatsapp_service_returns
 WHERE created_at < now() - interval '15 days' AND state IN ('queued', 'skipped');
 RETURN n;
END $$;

REVOKE ALL ON FUNCTION public.wa_next_service_shift(timestamptz), public.wa_service_return_window(timestamptz, timestamptz, timestamptz), public.wa_capture_service_return(), public.wa_service_return_allowed(uuid), public.wa_prepare_service_returns() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_next_service_shift(timestamptz), public.wa_service_return_window(timestamptz, timestamptz, timestamptz), public.wa_service_return_allowed(uuid), public.wa_prepare_service_returns() TO service_role;