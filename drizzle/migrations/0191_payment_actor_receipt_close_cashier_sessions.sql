-- Quem deu baixa: carimba novos pagamentos com o usuário autenticado, sem alterar valores.
CREATE OR REPLACE FUNCTION public.stamp_pdv_payment_actor() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid := auth.uid(); actor_name text; ts bigint; patch jsonb := '{}'::jsonb; rec record; pays jsonb; fresh boolean;
BEGIN
 IF actor IS NULL OR NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
 FOR rec IN
  SELECT n.value AS o, coalesce(p.pays,'[]'::jsonb) AS old_pays
  FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n
  LEFT JOIN (SELECT value->>'id' AS id, value->'payments' AS pays FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb))) p ON p.id=n.value->>'id'
  WHERE jsonb_typeof(n.value->'payments')='array' AND jsonb_array_length(n.value->'payments')>0 AND n.value->'payments' IS DISTINCT FROM p.pays
 LOOP
  IF ts IS NULL THEN
   SELECT nullif(trim(display_name),'') INTO actor_name FROM public.profiles WHERE id=actor;
   actor_name := coalesce(actor_name,'Equipe');
   ts := floor(extract(epoch FROM clock_timestamp())*1000);
  END IF;
  SELECT jsonb_agg(CASE WHEN s.is_new THEN s.v || jsonb_build_object('at',ts,'by',actor,'byName',actor_name) ELSE s.v END ORDER BY s.ord), coalesce(bool_or(s.is_new),false)
   INTO pays, fresh
  FROM (SELECT x.value AS v, x.ordinality AS ord,
         NOT (x.value ? 'at') AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(rec.old_pays) op WHERE op.value=x.value) AS is_new
        FROM jsonb_array_elements(rec.o->'payments') WITH ORDINALITY AS x(value, ordinality)) s;
  IF fresh THEN patch := patch || jsonb_build_object(rec.o->>'id', rec.o || jsonb_build_object('payments',pays,'paidBy',actor,'paidByName',actor_name)); END IF;
 END LOOP;
 IF patch <> '{}'::jsonb THEN
  NEW.data := jsonb_set(NEW.data,'{orders}',(SELECT jsonb_agg(coalesce(patch->(n.value->>'id'), n.value) ORDER BY n.ordinality) FROM jsonb_array_elements(NEW.data->'orders') WITH ORDINALITY AS n(value, ordinality)));
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.stamp_pdv_payment_actor() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS ac_stamp_payment_actor ON public.pdv_state;
CREATE TRIGGER ac_stamp_payment_actor BEFORE UPDATE ON public.pdv_state FOR EACH ROW EXECUTE FUNCTION public.stamp_pdv_payment_actor();

-- Baixa da comanda encerra o comprovante pendente do mesmo cliente; não cria pagamento nem conclui entrega.
CREATE OR REPLACE FUNCTION public.close_receipts_for_paid_orders() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid := auth.uid();
BEGIN
 UPDATE public.payment_receipts r SET state='confirmed', reviewed_at=now(), reviewed_by=coalesce(r.reviewed_by,actor), reason='Pedido marcado como pago no PDV'
 WHERE r.state IN ('review','unverified') AND r.order_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) o WHERE o->>'id'=r.order_id AND o->>'paymentStatus'='pago');
 IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
 WITH newly AS (
  SELECT n.value->>'id' AS id, n.value->>'number' AS num, public.normalize_phone(regexp_replace(n.value->>'customerPhone','\D','','g')) AS ph
  FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n
  WHERE n.value->>'paymentStatus'='pago' AND n.value->>'status'<>'cancelado' AND coalesce(n.value->>'customerPhone','')<>''
   AND n.value->>'id' NOT IN (SELECT o.value->>'id' FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb)) o WHERE o.value->>'paymentStatus'='pago' AND o.value->>'id' IS NOT NULL)
 ), matched AS (
  SELECT DISTINCT ON (r2.id) r2.id AS rid, nw.id, nw.num
  FROM newly nw JOIN public.payment_receipts r2 ON r2.state='review' AND r2.order_id IS NULL AND r2.received_at>=now()-interval '24 hours'
   AND public.normalize_phone(regexp_replace(r2.phone,'\D','','g'))=nw.ph
  WHERE nw.ph IS NOT NULL AND nw.ph<>''
   AND NOT EXISTS (SELECT 1 FROM public.whatsapp_order_requests q WHERE q.id=r2.request_id AND q.order_id IS NOT NULL AND q.order_id<>nw.id)
  ORDER BY r2.id, nw.num
 ), closed AS (
  UPDATE public.payment_receipts r SET state='confirmed', reviewed_at=now(), reviewed_by=actor, order_id=m.id, reason='Baixa da comanda #'||m.num||' no PDV'
  FROM matched m WHERE r.id=m.rid AND r.state='review' RETURNING r.id, m.num
 )
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
 SELECT c.id,'Comprovante encerrado pela baixa da comanda','Comanda #'||c.num||' paga no PDV',actor,coalesce((SELECT nullif(trim(display_name),'') FROM public.profiles WHERE id=actor),'Equipe') FROM closed c;
 RETURN NEW;
END $$;

-- Caixa mostra quem deu baixa na comanda.
CREATE OR REPLACE FUNCTION public.read_pdv_cashier()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; day_start bigint;
BEGIN
 IF NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 day_start=floor(extract(epoch FROM (now() AT TIME ZONE 'America/Sao_Paulo')::date)*1000);
 RETURN jsonb_build_object(
 'products',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','category',p->>'category','price',p->'price','stock',p->'stock','active',p->'active')) FROM jsonb_array_elements(coalesce(snapshot->'products','[]')) p),'[]'),
 'orders',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o->>'id','number',o->'number','kitchen',o->'kitchen','type',o->>'type','tableNumber',o->'tableNumber','customer',o->>'customer','customerPhone',o->>'customerPhone','invoice',o->'invoice','balanceDue',o->'balanceDue','refundDue',o->'refundDue','delivery',o->'delivery','status',o->>'status','paymentStatus',o->>'paymentStatus','paidByName',CASE WHEN o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o->'payments','[]'))>0 THEN coalesce(nullif(o->>'paidByName',''),(SELECT pr.display_name FROM public.profiles pr WHERE pr.id::text=o->>'cashierId')) END,'hasPayment',jsonb_array_length(coalesce(o->'payments','[]'))>0,'createdAt',o->'createdAt','note',o->>'note','extraFee',coalesce(o->>'extraFee','0')::numeric,'discount',coalesce(o->>'discount','0')::numeric,'fee',coalesce(o->>'fee','0')::numeric,'serviceFee',coalesce((o->>'serviceFee')::boolean,false),'serviceAmount',coalesce(o->>'serviceAmount','0')::numeric,'total',greatest(0,(SELECT coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0) FROM jsonb_array_elements(o->'items') i)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0)),'items',(SELECT jsonb_agg(jsonb_build_object('uid',i->>'uid','productId',i->>'productId','name',i->>'name','qty',i->'qty','price',i->'price','note',i->'note')) FROM jsonb_array_elements(o->'items') i)) ORDER BY (o->>'createdAt')::bigint) FROM jsonb_array_elements(coalesce(snapshot->'orders','[]')) o WHERE o->>'status' IN ('aberta','cozinha','pronto','entrega') OR (o->>'status' IN ('entregue','retirado','pago') AND coalesce((o->>'paidAt')::bigint,(o->>'createdAt')::bigint)>=day_start)),'[]'),
 'autoServiceOnTable',coalesce((snapshot->'settings'->>'autoServiceOnTable')::boolean,true),'deliveryFee',coalesce((snapshot->'settings'->>'deliveryFee')::numeric,0),'serviceFeePct',coalesce((snapshot->'settings'->>'serviceFeePct')::numeric,0),'paymentMethods',coalesce(snapshot->'settings'->'paymentMethods','[]'));
END $function$;

-- Conferência cega do caixa: abertura e fechamento informados pelo usuário Caixa.
CREATE TABLE public.cashier_sessions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 user_name text NOT NULL,
 shift_code text NOT NULL CHECK (shift_code IN ('morning','night')),
 opened_at timestamptz NOT NULL DEFAULT now(),
 opening_amount numeric NOT NULL CHECK (opening_amount>=0 AND opening_amount<=100000),
 closed_at timestamptz,
 closing_amount numeric CHECK (closing_amount IS NULL OR (closing_amount>=0 AND closing_amount<=100000)),
 abandoned boolean NOT NULL DEFAULT false
);
GRANT SELECT ON public.cashier_sessions TO authenticated;
GRANT ALL ON public.cashier_sessions TO service_role;
ALTER TABLE public.cashier_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY cashier_sessions_admin_read ON public.cashier_sessions FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()),'admin')));
CREATE UNIQUE INDEX cashier_sessions_one_open ON public.cashier_sessions (user_id) WHERE closed_at IS NULL AND NOT abandoned;
CREATE INDEX cashier_sessions_history ON public.cashier_sessions (opened_at DESC);
COMMENT ON TABLE public.cashier_sessions IS 'Blind cash counts typed by cashier users; amounts are readable by admins only and written only through RPCs.';

CREATE FUNCTION public.cashier_session_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.cashier_sessions;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT * INTO s FROM public.cashier_sessions WHERE user_id=auth.uid() AND closed_at IS NULL AND NOT abandoned AND opened_at>now()-interval '16 hours' ORDER BY opened_at DESC LIMIT 1;
 IF s.id IS NULL THEN RETURN jsonb_build_object('open',false); END IF;
 RETURN jsonb_build_object('open',true,'shift',s.shift_code,'openedAt',s.opened_at);
END $$;

CREATE FUNCTION public.open_cashier_session(p_shift text, p_amount numeric) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.cashier_sessions; who text;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF p_shift IS NULL OR p_shift NOT IN ('morning','night') THEN RAISE EXCEPTION 'Escolha o turno: manhã ou noite'; END IF;
 IF p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount<0 OR p_amount>100000 THEN RAISE EXCEPTION 'Informe o valor em dinheiro que está no caixa'; END IF;
 PERFORM pg_advisory_xact_lock(742031, hashtext(auth.uid()::text));
 SELECT * INTO s FROM public.cashier_sessions WHERE user_id=auth.uid() AND closed_at IS NULL AND NOT abandoned AND opened_at>now()-interval '16 hours' ORDER BY opened_at DESC LIMIT 1;
 IF s.id IS NOT NULL THEN RETURN jsonb_build_object('open',true,'shift',s.shift_code,'openedAt',s.opened_at,'already',true); END IF;
 UPDATE public.cashier_sessions SET abandoned=true WHERE user_id=auth.uid() AND closed_at IS NULL AND NOT abandoned;
 SELECT nullif(trim(display_name),'') INTO who FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.cashier_sessions(user_id,user_name,shift_code,opening_amount) VALUES(auth.uid(),coalesce(who,'Caixa'),p_shift,round(p_amount,2)) RETURNING * INTO s;
 RETURN jsonb_build_object('open',true,'shift',s.shift_code,'openedAt',s.opened_at);
END $$;

CREATE FUNCTION public.close_cashier_session(p_amount numeric) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount<0 OR p_amount>100000 THEN RAISE EXCEPTION 'Informe o valor em dinheiro que está no caixa'; END IF;
 PERFORM pg_advisory_xact_lock(742031, hashtext(auth.uid()::text));
 UPDATE public.cashier_sessions SET closed_at=now(), closing_amount=round(p_amount,2)
 WHERE id=(SELECT id FROM public.cashier_sessions WHERE user_id=auth.uid() AND closed_at IS NULL AND NOT abandoned ORDER BY opened_at DESC LIMIT 1)
 RETURNING id INTO sid;
 IF sid IS NULL THEN RAISE EXCEPTION 'Nenhum caixa aberto para fechar'; END IF;
 RETURN true;
END $$;

REVOKE ALL ON FUNCTION public.cashier_session_status() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_cashier_session(text,numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_cashier_session(numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cashier_session_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.open_cashier_session(text,numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_cashier_session(numeric) TO authenticated;
