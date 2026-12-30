-- A manual, fully settled Pix is authoritative; receipt reconciliation never writes payments.
CREATE OR REPLACE FUNCTION public.pdv_order_has_confirmed_pix(_order jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(
  _order->>'status'<>'cancelado' AND _order->>'paymentStatus'='pago'
  AND coalesce(nullif(_order->>'balanceDue','')::numeric,0)<=0
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(_order->'payments','[]'::jsonb)) p
      WHERE lower(trim(p->>'method'))='pix' AND coalesce(p->>'verification','')<>'unverified'
        AND coalesce(nullif(p->>'amount','')::numeric,0)>0)
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(_order->'payments','[]'::jsonb)) p
      WHERE p->>'verification'='unverified'),false)
$$;
REVOKE ALL ON FUNCTION public.pdv_order_has_confirmed_pix(jsonb) FROM PUBLIC,anon,authenticated;

-- Internal matcher: explicit linkage wins. A phone-only match is allowed only for
-- one non-cancelled order within 24h and no other active, unaccepted request.
CREATE OR REPLACE FUNCTION public.pdv_receipt_paid_pix_order(
 _snapshot jsonb, _order_id text, _request_id uuid, _phone text, _received timestamptz
) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE linked text; matches jsonb[]; normalized text := public.normalize_phone(_phone);
BEGIN
 IF _request_id IS NOT NULL THEN
  SELECT q.order_id INTO linked FROM public.whatsapp_order_requests q
   WHERE q.id=_request_id AND q.status NOT IN ('cancelled','rejected');
  IF linked IS NULL OR (_order_id IS NOT NULL AND linked<>_order_id) THEN RETURN NULL; END IF;
 END IF;
 linked:=coalesce(_order_id,linked);
 IF linked IS NOT NULL THEN
  RETURN (SELECT o->>'id' FROM jsonb_array_elements(coalesce(_snapshot->'orders','[]'::jsonb)) o
    WHERE o->>'id'=linked AND public.pdv_order_has_confirmed_pix(o) LIMIT 1);
 END IF;
 IF normalized IS NULL OR _received IS NULL THEN RETURN NULL; END IF;
 IF EXISTS(SELECT 1 FROM public.whatsapp_order_requests q
  WHERE q.order_id IS NULL AND q.status IN ('awaiting_acceptance','accepted')
   AND public.normalize_phone(q.phone)=normalized
   AND q.created_at BETWEEN _received-interval '24 hours' AND _received+interval '24 hours') THEN
  RETURN NULL;
 END IF;
 SELECT array_agg(o) INTO matches
 FROM jsonb_array_elements(coalesce(_snapshot->'orders','[]'::jsonb)) o
 WHERE o->>'status'<>'cancelado'
   AND (o->>'createdAt') ~ '^[0-9]{1,15}$'
   AND abs(extract(epoch FROM (to_timestamp((o->>'createdAt')::numeric/1000)-_received)))<=86400
   AND public.normalize_phone(coalesce(nullif(trim(o->>'customerPhone'),''),
       (SELECT nullif(trim(d.phone),'') FROM public.delivery_orders d WHERE d.order_id=o->>'id' LIMIT 1),
       (SELECT nullif(trim(q.phone),'') FROM public.whatsapp_order_requests q WHERE q.order_id=o->>'id' LIMIT 1)))=normalized;
 IF cardinality(matches)=1 AND public.pdv_order_has_confirmed_pix(matches[1]) THEN RETURN matches[1]->>'id'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.pdv_receipt_paid_pix_order(jsonb,text,uuid,text,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.close_receipts_for_paid_orders()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid:=auth.uid(); actor_label text;
BEGIN
 IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
 SELECT coalesce(nullif(trim(display_name),''),'Equipe') INTO actor_label FROM public.profiles WHERE id=actor;
 WITH newly AS MATERIALIZED (
  SELECT n->>'id' AS id, public.normalize_phone(coalesce(nullif(trim(n->>'customerPhone'),''),
   (SELECT nullif(trim(d.phone),'') FROM public.delivery_orders d WHERE d.order_id=n->>'id' LIMIT 1),
   (SELECT nullif(trim(q.phone),'') FROM public.whatsapp_order_requests q WHERE q.order_id=n->>'id' LIMIT 1))) AS phone
  FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n
  WHERE public.pdv_order_has_confirmed_pix(n) AND NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb)) o
    WHERE o->>'id'=n->>'id' AND public.pdv_order_has_confirmed_pix(o)
  )
 ), candidates AS MATERIALIZED (
  SELECT r.id,public.pdv_receipt_paid_pix_order(NEW.data,r.order_id,r.request_id,r.phone,r.received_at) AS oid
  FROM public.payment_receipts r
  LEFT JOIN public.whatsapp_order_requests q ON q.id=r.request_id
  WHERE r.state IN ('review','unverified')
   AND coalesce(r.reason,'') NOT ILIKE 'Possível reutilização%'
   AND EXISTS(SELECT 1 FROM newly n WHERE n.id=coalesce(r.order_id,q.order_id)
    OR (r.order_id IS NULL AND r.request_id IS NULL AND r.received_at>=now()-interval '48 hours'
      AND n.phone=public.normalize_phone(r.phone)))
 ), closed AS (
  UPDATE public.payment_receipts r SET state='confirmed',reviewed_at=now(),reviewed_by=coalesce(r.reviewed_by,actor),
   order_id=c.oid,reason='Pix já recebido no PDV — comprovante encerrado sem nova baixa'
  FROM candidates c WHERE r.id=c.id AND c.oid IS NOT NULL AND r.state IN ('review','unverified')
  RETURNING r.id
 )
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
 SELECT id,'Comprovante encerrado pela baixa Pix','Pix já recebido no PDV; nenhum pagamento adicional',actor,coalesce(actor_label,'Equipe') FROM closed;
 RETURN NEW;
END $$;

-- Receipt arriving after the Pix or linked to the paid order later: same rule.
CREATE OR REPLACE FUNCTION public.close_receipt_after_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snapshot jsonb; oid text;
BEGIN
 IF NEW.state NOT IN ('review','unverified') OR coalesce(NEW.reason,'') ILIKE 'Possível reutilização%' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.order_id IS NOT DISTINCT FROM OLD.order_id AND NEW.request_id IS NOT DISTINCT FROM OLD.request_id THEN RETURN NEW; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 oid:=public.pdv_receipt_paid_pix_order(snapshot,NEW.order_id,NEW.request_id,NEW.phone,NEW.received_at);
 IF oid IS NULL THEN RETURN NEW; END IF;
 UPDATE public.payment_receipts SET state='confirmed',reviewed_at=now(),reviewed_by=coalesce(reviewed_by,auth.uid()),
   order_id=oid,reason='Pix já recebido no PDV — comprovante encerrado sem nova baixa'
 WHERE id=NEW.id AND state IN ('review','unverified');
 IF FOUND THEN
  INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  VALUES(NEW.id,'Comprovante encerrado pela baixa Pix','Pix já recebido no PDV; nenhum pagamento adicional',auth.uid(),'Equipe');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.close_receipt_after_link() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS close_receipt_after_link ON public.payment_receipts;
CREATE TRIGGER close_receipt_after_link AFTER UPDATE OF order_id,request_id ON public.payment_receipts
 FOR EACH ROW EXECUTE FUNCTION public.close_receipt_after_link();

-- Preserve the original inbound validator and storage behaviour, but replace its
-- former same-phone/any-payment closure with the single conservative matcher.
CREATE OR REPLACE FUNCTION public.record_payment_receipt(_message uuid, _path text, _hash text, _evidence jsonb, _request uuid, _compatible boolean, _reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  mid public.whatsapp_messages;
  r public.whatsapp_order_requests;
  rid uuid;
  duplicate boolean;
  total numeric;
  s jsonb;
  o jsonb;
  settled_oid text;
  enabled boolean;
  final_state text := 'review';
  norm_phone text;
  linked_order_id text;
  reviewed_ts timestamptz := NULL;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  PERFORM pg_advisory_xact_lock(742019);
  SELECT id INTO rid FROM public.payment_receipts WHERE message_id=_message;
  IF rid IS NOT NULL THEN RETURN rid; END IF;
  SELECT * INTO mid FROM public.whatsapp_messages WHERE id=_message AND direction='in';
  IF mid.id IS NULL THEN RAISE EXCEPTION 'Mensagem inválida'; END IF;

  norm_phone := public.normalize_phone(mid.phone);
  SELECT EXISTS(
    SELECT 1 FROM public.payment_receipts
    WHERE (file_hash=_hash AND _hash IS NOT NULL)
       OR (transaction_id=nullif(_evidence->>'transactionId','') AND transaction_id IS NOT NULL)
  ) INTO duplicate;

  SELECT * INTO r
  FROM public.whatsapp_order_requests
  WHERE id=_request
    AND (phone=mid.phone OR (norm_phone IS NOT NULL AND public.normalize_phone(phone)=norm_phone))
  FOR UPDATE;

  SELECT data INTO s FROM public.pdv_state WHERE id=1 FOR UPDATE;
  IF r.order_id IS NOT NULL THEN
    SELECT value INTO o FROM jsonb_array_elements(coalesce(s->'orders','[]'::jsonb)) WHERE value->>'id'=r.order_id;
  END IF;
  SELECT coalesce((business->>'autoReceiptPayment')::boolean,false) INTO enabled FROM public.whatsapp_settings WHERE id=1;
  total := coalesce(r.quoted_total,0);
  linked_order_id := r.order_id;

  IF r.id IS NULL OR duplicate OR r.status NOT IN ('awaiting_acceptance','accepted') OR o->>'status'='cancelado'
     OR coalesce(r.request->'delivery'->>'paymentMethod',r.request->>'payment') IS DISTINCT FROM 'Pix'
     OR _evidence->>'state' IS DISTINCT FROM 'completed'
     OR _evidence->>'isPixReceipt' IS DISTINCT FROM 'true'
     OR nullif(_evidence->>'amount','')::numeric IS DISTINCT FROM total
     OR nullif(_evidence->>'transactionId','') IS NULL
     OR _path IS NULL OR _hash IS NULL THEN
    _compatible := false;
  END IF;

  IF NOT duplicate THEN
    settled_oid:=public.pdv_receipt_paid_pix_order(s,linked_order_id,r.id,mid.phone,now());
    IF settled_oid IS NOT NULL THEN
      _compatible:=false;
      linked_order_id:=settled_oid;
      final_state:='confirmed';
      reviewed_ts:=now();
      _reason:='Pix já recebido no PDV — comprovante encerrado sem nova baixa';
    END IF;
  END IF;

  IF duplicate THEN _reason := 'Possível reutilização de comprovante'; final_state := 'review'; reviewed_ts := NULL; END IF;
  IF final_state='review' AND enabled AND _compatible THEN final_state := 'unverified'; END IF;

  INSERT INTO public.payment_receipts(message_id,phone,request_id,order_id,storage_path,file_hash,transaction_id,evidence,state,reason,amount,reviewed_at)
  VALUES(_message,mid.phone,r.id,linked_order_id,_path,_hash,nullif(_evidence->>'transactionId',''),_evidence,final_state,_reason,total,reviewed_ts)
  RETURNING id INTO rid;

  INSERT INTO public.payment_receipt_events(receipt_id,action,reason)
  VALUES(
    rid,
    CASE
      WHEN final_state='confirmed' THEN 'Comprovante encerrado — comanda já paga no PDV'
      WHEN final_state='unverified' THEN 'Comprovante recebido — aguardando conferência'
      ELSE 'Comprovante precisa de conferência'
    END,
    _reason
  );

  UPDATE public.whatsapp_conversations SET attendance_status='needs_reply',awaiting_since=now() WHERE phone=mid.phone;
  RETURN rid;
END $function$
;

CREATE OR REPLACE FUNCTION public.mark_receipt_received(_id uuid, _order text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.payment_receipts; s jsonb; o jsonb; req public.whatsapp_order_requests; total numeric; actor_name_value text;
BEGIN
IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
PERFORM pg_advisory_xact_lock(742019);
SELECT * INTO r FROM public.payment_receipts WHERE id=_id FOR UPDATE;
IF r.id IS NULL OR r.storage_path IS NULL THEN RAISE EXCEPTION 'Anexe o arquivo antes de registrar'; END IF;
SELECT data INTO s FROM public.pdv_state WHERE id=1 FOR UPDATE;
SELECT value INTO o FROM jsonb_array_elements(s->'orders') WHERE value->>'id'=_order;
IF o IS NULL OR o->>'status'='cancelado' THEN RAISE EXCEPTION 'Pedido inexistente ou cancelado: verificar com o caixa'; END IF;
IF public.normalize_phone(o->>'customerPhone') IS DISTINCT FROM public.normalize_phone(r.phone) THEN RAISE EXCEPTION 'Arquivo e pedido pertencem a clientes diferentes'; END IF;
IF r.order_id IS NOT NULL AND r.order_id<>_order THEN RAISE EXCEPTION 'Comprovante já vinculado a outro pedido'; END IF;
IF r.state IN ('unverified','confirmed') THEN RETURN; END IF;
IF EXISTS(SELECT 1 FROM public.payment_receipts x WHERE x.id<>r.id AND ((r.file_hash IS NOT NULL AND x.file_hash=r.file_hash) OR (r.transaction_id IS NOT NULL AND x.transaction_id=r.transaction_id))) THEN RAISE EXCEPTION 'Comprovante já registrado: verificar reutilização'; END IF;
IF public.pdv_order_has_confirmed_pix(o) THEN
 UPDATE public.payment_receipts SET order_id=_order,state='confirmed',reviewed_at=now(),reviewed_by=auth.uid(),
  reason='Pix já recebido no PDV — comprovante encerrado sem nova baixa' WHERE id=r.id;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  VALUES(r.id,'Comprovante encerrado pela baixa Pix','Pix já recebido no PDV; nenhum pagamento adicional',auth.uid(),'Equipe');
 RETURN;
END IF;
IF jsonb_array_length(coalesce(o->'payments','[]'))>0 THEN RAISE EXCEPTION 'Pedido já possui pagamento'; END IF;
SELECT * INTO req FROM public.whatsapp_order_requests WHERE order_id=_order;
IF req.status IN ('cancelled','rejected') THEN RAISE EXCEPTION 'Pedido recusado/cancelado'; END IF;
total=greatest(0,coalesce((SELECT sum((i->>'price')::numeric*(i->>'qty')::numeric) FROM jsonb_array_elements(o->'items') i),0)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0));
UPDATE public.payment_receipts SET order_id=_order,request_id=coalesce(req.id,r.request_id),state='unverified',amount=total,reason='Comprovante recebido; pagamento ainda não conferido',reviewed_at=NULL,reviewed_by=NULL WHERE id=r.id;

SELECT display_name INTO actor_name_value FROM public.profiles WHERE id=auth.uid();
INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name) VALUES(r.id,'Comprovante recebido',CASE WHEN auth.role()='service_role' THEN 'Reconhecimento automático; sem confirmação bancária' ELSE 'Registro manual; sem confirmação bancária' END,auth.uid(),coalesce(actor_name_value,'Automação'));
END $function$
;

CREATE OR REPLACE FUNCTION public.review_payment_receipt(_id uuid, _confirm boolean, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.payment_receipts; req public.whatsapp_order_requests; s jsonb; o jsonb; ps jsonb; name text;
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF NOT _confirm AND length(trim(coalesce(_reason,'')))<3 THEN RAISE EXCEPTION 'Informe o motivo da correção'; END IF;
 PERFORM pg_advisory_xact_lock(742019); SELECT * INTO r FROM public.payment_receipts WHERE id=_id FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'Comprovante não encontrado'; END IF;
 IF r.state='archived' THEN RAISE EXCEPTION 'Reabra o comprovante arquivado antes da conferência'; END IF;
 IF (_confirm AND r.state='confirmed') OR (NOT _confirm AND r.state='corrected') THEN RETURN; END IF;
 SELECT * INTO req FROM public.whatsapp_order_requests WHERE id=r.request_id;
 SELECT data INTO s FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT value INTO o FROM jsonb_array_elements(s->'orders') WHERE value->>'id'=coalesce(r.order_id,req.order_id);
 IF NOT _confirm AND r.state='confirmed' AND o IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM jsonb_array_elements(coalesce(o->'payments','[]'::jsonb)) p WHERE p->>'receiptId'=r.id::text
 ) THEN RAISE EXCEPTION 'Comprovante encerrado por pagamento independente; revise o pagamento original no PDV'; END IF;
 IF _confirm AND o IS NULL THEN RAISE EXCEPTION 'Vincule e aceite o pedido antes de confirmar a baixa'; END IF;
 IF _confirm AND o->>'status'='cancelado' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(o->'payments','[]')) p WHERE p->>'receiptId'=r.id::text) THEN RAISE EXCEPTION 'Pedido cancelado: resolver recebimento ou reembolso, sem reativar'; END IF;
 SELECT coalesce(jsonb_agg(CASE WHEN p->>'receiptId'=r.id::text THEN p||jsonb_build_object('verification','confirmed') ELSE p END),'[]') INTO ps FROM jsonb_array_elements(coalesce(o->'payments','[]')) p WHERE _confirm OR p->>'receiptId' IS DISTINCT FROM r.id::text;
 IF _confirm AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(ps) p WHERE p->>'receiptId'=r.id::text) THEN
 IF jsonb_array_length(ps)>0 THEN RAISE EXCEPTION 'Pedido já possui pagamento: não registrar novamente'; END IF;
 ps=jsonb_build_array(jsonb_build_object('method','Pix','amount',r.amount,'receiptId',r.id,'origin','Conferência manual de comprovante','verification','confirmed'));
 END IF;
 IF o IS NOT NULL THEN UPDATE public.pdv_state SET data=jsonb_set(s,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=o->>'id' THEN value||jsonb_build_object('payments',ps,'paymentStatus',CASE WHEN _confirm THEN 'pago' ELSE 'pendente' END,'paidAt',CASE WHEN _confirm THEN coalesce(value->'paidAt',to_jsonb(floor(extract(epoch FROM now())*1000))) ELSE 'null'::jsonb END) ELSE value END) FROM jsonb_array_elements(s->'orders'))),revision=revision+1,updated_at=now() WHERE id=1; END IF;
 SELECT display_name INTO name FROM public.profiles WHERE id=auth.uid();
 UPDATE public.payment_receipts SET state=CASE WHEN _confirm THEN 'confirmed' ELSE 'corrected' END,reviewed_at=now(),reviewed_by=auth.uid(),order_id=coalesce(r.order_id,req.order_id) WHERE id=r.id;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name) VALUES(r.id,CASE WHEN _confirm THEN 'Recebimento confirmado pela equipe' ELSE 'Baixa corrigida' END,coalesce(_reason,''),auth.uid(),coalesce(name,'Atendente'));
END $function$
;

-- A separate archive state means "no confirmation", never "paid".
ALTER TABLE public.payment_receipts DROP CONSTRAINT payment_receipts_state_check;
ALTER TABLE public.payment_receipts ADD CONSTRAINT payment_receipts_state_check
 CHECK(state IN ('review','unverified','confirmed','corrected','archived'));

CREATE OR REPLACE FUNCTION public.archive_unlinked_receipt(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742019);
 UPDATE public.payment_receipts SET state='archived',reviewed_at=now(),reviewed_by=actor
 WHERE id=_id AND state='review' AND order_id IS NULL AND request_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Somente arquivo sem pedido vinculado pode ser arquivado'; END IF;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
 VALUES(_id,'Arquivado sem confirmação financeira','Arquivo sem vínculo; nenhuma venda ou pagamento alterado',actor,'Equipe');
END $$;

CREATE OR REPLACE FUNCTION public.reopen_archived_receipt(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742019);
 UPDATE public.payment_receipts SET state='review',reviewed_at=NULL,reviewed_by=NULL WHERE id=_id AND state='archived';
 IF NOT FOUND THEN RAISE EXCEPTION 'Arquivo não está arquivado'; END IF;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
 VALUES(_id,'Reaberto para conferência','Solicitação da equipe; nenhum pagamento alterado',auth.uid(),'Equipe');
END $$;
REVOKE ALL ON FUNCTION public.archive_unlinked_receipt(uuid),public.reopen_archived_receipt(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.archive_unlinked_receipt(uuid),public.reopen_archived_receipt(uuid) TO authenticated;

-- Stale clients may not confirm an archived file before reopening it.
CREATE OR REPLACE FUNCTION public.confirm_receipt_payment(_id uuid, _method text DEFAULT 'Pix'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE r public.payment_receipts; req public.whatsapp_order_requests; s jsonb; o jsonb; ps jsonb; name text; total numeric; already numeric; amt numeric; remaining numeric; m text:=coalesce(nullif(trim(_method),''),'Pix'); ts bigint:=floor(extract(epoch FROM now())*1000);
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742019);
 SELECT * INTO r FROM public.payment_receipts WHERE id=_id FOR UPDATE;
 IF r.id IS NULL THEN RAISE EXCEPTION 'Comprovante não encontrado'; END IF;
 IF r.state='archived' THEN RAISE EXCEPTION 'Reabra o comprovante arquivado antes da conferência'; END IF;
 IF r.state='confirmed' THEN RETURN jsonb_build_object('already',true); END IF;
 SELECT * INTO req FROM public.whatsapp_order_requests WHERE id=r.request_id;
 SELECT data INTO s FROM public.pdv_state WHERE id=1 FOR UPDATE;
 IF coalesce((s->'cash'->>'open')::boolean,false) IS NOT TRUE THEN RAISE EXCEPTION 'CAIXA_FECHADO: abra o caixa antes de confirmar o pagamento'; END IF;
 IF jsonb_typeof(s->'paymentMethods')='array' AND NOT (s->'paymentMethods') ? m THEN RAISE EXCEPTION 'Forma de pagamento inválida'; END IF;
 SELECT value INTO o FROM jsonb_array_elements(s->'orders') WHERE value->>'id'=coalesce(r.order_id,req.order_id);
 IF o IS NULL THEN RAISE EXCEPTION 'Vincule e aceite o pedido antes de confirmar o pagamento'; END IF;
 IF o->>'status'='cancelado' THEN RAISE EXCEPTION 'Pedido cancelado: resolver recebimento ou reembolso, sem reativar'; END IF;
 total:=greatest(0,(SELECT coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0) FROM jsonb_array_elements(o->'items') i)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0));
 SELECT coalesce(sum((p->>'amount')::numeric),0) INTO already FROM jsonb_array_elements(coalesce(o->'payments','[]')) p WHERE coalesce(p->>'verification','')<>'unverified' AND p->>'receiptId' IS DISTINCT FROM r.id::text;
 remaining:=greatest(0,total-already);
 IF remaining<=0.004 THEN RAISE EXCEPTION 'Pedido já está quitado: nada a receber'; END IF;
 amt:=round(least(coalesce(nullif(r.amount,0),remaining),remaining),2);
 SELECT display_name INTO name FROM public.profiles WHERE id=auth.uid();
 SELECT coalesce(jsonb_agg(p),'[]') INTO ps FROM jsonb_array_elements(coalesce(o->'payments','[]')) p WHERE p->>'receiptId' IS DISTINCT FROM r.id::text;
 ps:=ps||jsonb_build_array(jsonb_build_object('method',m,'amount',amt,'receiptId',r.id,'origin','Comprovante conferido no caixa','verification','confirmed','confirmedBy',auth.uid(),'confirmedByName',coalesce(name,'Atendente'),'confirmedAt',ts));
 UPDATE public.pdv_state SET data=jsonb_set(s,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=o->>'id' THEN value||jsonb_build_object('payments',ps,'paymentStatus',CASE WHEN remaining-amt<=0.004 THEN 'pago' ELSE 'pendente' END,'paidAt',CASE WHEN remaining-amt<=0.004 THEN to_jsonb(ts) ELSE coalesce(value->'paidAt','null'::jsonb) END,'cashierId',auth.uid()) ELSE value END) FROM jsonb_array_elements(s->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
 UPDATE public.payment_receipts SET state='confirmed',reviewed_at=now(),reviewed_by=auth.uid(),order_id=o->>'id' WHERE id=r.id;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name) VALUES(r.id,'Pagamento conferido e lançado no caixa',format('%s %s · saldo restante %s',m,amt,greatest(0,remaining-amt)),auth.uid(),coalesce(name,'Atendente'));
 RETURN jsonb_build_object('amount',amt,'remaining',greatest(0,remaining-amt),'paid',remaining-amt<=0.004);
END $function$
;
CREATE OR REPLACE FUNCTION public.confirm_receipt_without_order(_id uuid, _method text DEFAULT 'Pix'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  r public.payment_receipts;
  m text := coalesce(nullif(trim(_method), ''), 'Pix');
  actor_name text;
BEGIN
  IF NOT public.wa_staff() THEN
    RAISE EXCEPTION 'Sem permissão';
  END IF;
  PERFORM pg_advisory_xact_lock(742019);
  SELECT * INTO r FROM public.payment_receipts WHERE id = _id FOR UPDATE;
  IF r.id IS NULL THEN
    RAISE EXCEPTION 'Comprovante não encontrado';
  END IF;
  IF r.state = 'archived' THEN RAISE EXCEPTION 'Reabra o comprovante arquivado antes da conferência'; END IF;
  IF r.state = 'confirmed' THEN
    RETURN jsonb_build_object('already', true, 'withoutOrder', true);
  END IF;
  IF r.request_id IS NOT NULL OR r.order_id IS NOT NULL THEN
    RAISE EXCEPTION 'Comprovante vinculado: use a confirmação com pedido';
  END IF;

  SELECT display_name INTO actor_name FROM public.profiles WHERE id = auth.uid();
  UPDATE public.payment_receipts
  SET state = 'confirmed', reviewed_at = now(), reviewed_by = auth.uid()
  WHERE id = r.id;
  INSERT INTO public.payment_receipt_events (receipt_id, action, reason, actor, actor_name)
  VALUES (
    r.id,
    'Comprovante Pix conferido sem pedido',
    format('%s · confirmação manual sem lançamento em vendas ou comandas', m),
    auth.uid(),
    coalesce(actor_name, 'Atendente')
  );
  RETURN jsonb_build_object('withoutOrder', true, 'confirmed', true, 'amount', r.amount);
END $function$
;

-- Backfill only demonstrably settled Pix; preserve unresolved/cancelled records.
WITH candidates AS MATERIALIZED (
 SELECT r.id, public.pdv_receipt_paid_pix_order(s.data,r.order_id,r.request_id,r.phone,r.received_at) AS oid
 FROM public.payment_receipts r CROSS JOIN public.pdv_state s
 WHERE s.id=1 AND r.state IN ('review','unverified') AND coalesce(r.reason,'') NOT ILIKE 'Possível reutilização%'
), closed AS (
 UPDATE public.payment_receipts r SET state='confirmed',reviewed_at=now(),order_id=c.oid,
 reason='Pix já recebido no PDV — comprovante encerrado sem nova baixa'
 FROM candidates c WHERE r.id=c.id AND c.oid IS NOT NULL AND r.state IN ('review','unverified') RETURNING r.id
)
INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor_name)
SELECT id,'Comprovante encerrado pela baixa Pix','Pix já recebido no PDV; nenhum pagamento adicional','Sistema' FROM closed;
