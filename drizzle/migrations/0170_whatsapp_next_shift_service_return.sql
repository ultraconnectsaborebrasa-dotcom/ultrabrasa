CREATE FUNCTION public.wa_next_service_shift(_at timestamptz) RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT (date_trunc('day',_at AT TIME ZONE 'America/Sao_Paulo') + CASE WHEN (_at AT TIME ZONE 'America/Sao_Paulo')::time < time '08:00' THEN interval '8 hours' WHEN (_at AT TIME ZONE 'America/Sao_Paulo')::time < time '16:00' THEN interval '16 hours' ELSE interval '1 day 8 hours' END) AT TIME ZONE 'America/Sao_Paulo';
$$;
CREATE FUNCTION public.wa_service_return_window(_target timestamptz,_inbound timestamptz,_now timestamptz) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(_now>=_target AND _now<_inbound+interval '24 hours' AND _inbound<=_now AND _now<(_target+CASE WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time=time '08:00' THEN interval '6 hours 20 minutes' ELSE interval '6 hours 10 minutes' END),false);
$$;
CREATE TABLE public.whatsapp_service_returns (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), phone text NOT NULL REFERENCES public.whatsapp_conversations(phone) ON DELETE CASCADE,
 inbound_at timestamptz NOT NULL, target_shift timestamptz NOT NULL, job_id uuid,
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','queued','skipped')),
 created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(phone,target_shift)
);
GRANT ALL ON public.whatsapp_service_returns TO service_role;
ALTER TABLE public.whatsapp_service_returns ENABLE ROW LEVEL SECURITY;
CREATE INDEX whatsapp_service_returns_due_idx ON public.whatsapp_service_returns(target_shift,id) WHERE state='pending';
CREATE INDEX whatsapp_service_returns_job_idx ON public.whatsapp_service_returns(job_id) WHERE job_id IS NOT NULL;
CREATE INDEX whatsapp_service_returns_phone_idx ON public.whatsapp_service_returns(phone);
CREATE FUNCTION public.wa_capture_service_return() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.whatsapp_settings; t time;
BEGIN
 IF NEW.last_inbound_at IS NULL THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN IF NEW.last_inbound_at IS NOT DISTINCT FROM OLD.last_inbound_at THEN RETURN NEW; END IF; END IF;
 IF NEW.last_inbound_at<now()-interval '24 hours' OR NEW.last_inbound_at>now()+interval '1 minute' OR NEW.assigned_to IS NOT NULL OR NEW.automation_paused THEN RETURN NEW; END IF;
 SELECT * INTO s FROM public.whatsapp_settings WHERE id=1;
 IF NOT coalesce(s.auto_reply_enabled,false) THEN RETURN NEW; END IF;
 t=(NEW.last_inbound_at AT TIME ZONE 'America/Sao_Paulo')::time;
 IF NOT coalesce((s.business->>'stockExhausted')::boolean,false) AND t>=time '08:00' AND t<time '22:10' THEN RETURN NEW; END IF;
 INSERT INTO public.whatsapp_service_returns(phone,inbound_at,target_shift) VALUES(NEW.phone,NEW.last_inbound_at,public.wa_next_service_shift(NEW.last_inbound_at)) ON CONFLICT(phone,target_shift) DO UPDATE SET inbound_at=greatest(whatsapp_service_returns.inbound_at,EXCLUDED.inbound_at) WHERE whatsapp_service_returns.state='pending';
 RETURN NEW;
END $$;
CREATE TRIGGER wa_capture_service_return AFTER INSERT OR UPDATE OF last_inbound_at ON public.whatsapp_conversations FOR EACH ROW EXECUTE FUNCTION public.wa_capture_service_return();
CREATE FUNCTION public.wa_service_return_allowed(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT coalesce(EXISTS(SELECT 1 FROM public.whatsapp_service_returns r JOIN public.whatsapp_conversations c ON c.phone=r.phone CROSS JOIN public.whatsapp_settings s
 WHERE r.id=_id AND s.id=1 AND r.state IN ('pending','queued')
 AND public.wa_service_return_window(r.target_shift,r.inbound_at,now())
 AND s.auto_reply_enabled AND s.account_state='ok' AND NOT coalesce((s.business->>'stockExhausted')::boolean,false) AND NOT coalesce((s.business->>'circuitPaused')::boolean,false)
 AND NOT c.automation_paused AND c.assigned_to IS NULL AND c.attendance_status<>'finished' AND c.last_inbound_at=r.inbound_at
 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_order_requests q WHERE q.phone=r.phone AND (q.status='awaiting_acceptance' OR (q.status='accepted' AND EXISTS(SELECT 1 FROM public.pdv_state p CROSS JOIN LATERAL jsonb_array_elements(p.data->'orders') o WHERE p.id=1 AND o->>'id'=q.order_id AND coalesce(o->>'status','') NOT IN ('entregue','retirado','cancelado')))))
 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages m WHERE m.phone=r.phone AND m.direction='out' AND m.created_at>=r.inbound_at AND m.status IN ('accepted','sent','delivered','read') AND m.wa_message_id IS NOT NULL AND m.reply_to IS DISTINCT FROM r.job_id::text AND coalesce(m.body,'') NOT LIKE 'Infelizmente, hoje já encerramos nossos atendimentos!%')
 ),false);
$$;
CREATE FUNCTION public.wa_prepare_service_returns() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.whatsapp_service_returns; jid uuid; n integer=0; s public.whatsapp_settings;
BEGIN
 IF NOT pg_try_advisory_xact_lock(742029) THEN RETURN 0; END IF;
 SELECT * INTO s FROM public.whatsapp_settings WHERE id=1;
 IF s.id IS NULL OR NOT s.auto_reply_enabled OR s.account_state<>'ok' OR coalesce((s.business->>'stockExhausted')::boolean,false) OR coalesce((s.business->>'circuitPaused')::boolean,false) THEN RETURN 0; END IF;
 FOR r IN SELECT * FROM public.whatsapp_service_returns WHERE state='pending' AND target_shift<=now() ORDER BY target_shift,id FOR UPDATE SKIP LOCKED LIMIT 100 LOOP
  IF NOT public.wa_service_return_allowed(r.id) THEN UPDATE public.whatsapp_service_returns SET state='skipped' WHERE id=r.id; CONTINUE; END IF;
  INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload) VALUES('service-return:'||r.id,r.phone,'text',jsonb_build_object('automatic',true,'serviceReturnId',r.id,'text',E'Oi! Tudo bem? 😊\n\nNão conseguimos atender você quando nos chamou. Nosso atendimento já voltou.\n\nVocê ainda precisa de ajuda? Estamos por aqui! ❤️')) ON CONFLICT(dedup_key) DO NOTHING;
  SELECT id INTO jid FROM public.whatsapp_jobs WHERE dedup_key='service-return:'||r.id;
  IF jid IS NULL THEN RAISE EXCEPTION 'Não foi possível reservar o retorno'; END IF;
  UPDATE public.whatsapp_service_returns SET state='queued',job_id=jid WHERE id=r.id;
  n=n+1;
 END LOOP;
 DELETE FROM public.whatsapp_service_returns WHERE created_at<now()-interval '15 days' AND state IN ('queued','skipped');
 RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.wa_next_service_shift(timestamptz),public.wa_service_return_window(timestamptz,timestamptz,timestamptz),public.wa_capture_service_return(),public.wa_service_return_allowed(uuid),public.wa_prepare_service_returns() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_next_service_shift(timestamptz),public.wa_service_return_window(timestamptz,timestamptz,timestamptz),public.wa_service_return_allowed(uuid),public.wa_prepare_service_returns() TO service_role;
COMMENT ON TABLE public.whatsapp_service_returns IS 'Service-only next-shift replies to recent inbound contacts, no promotion, no historical backfill; deduplicated through existing WhatsApp jobs.';