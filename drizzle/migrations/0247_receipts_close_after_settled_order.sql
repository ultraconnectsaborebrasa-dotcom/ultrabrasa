-- Confirming a full payment is authoritative for the ORDER, regardless of method.
-- A file is not a Pix payment when the recorded method was cash/card; archive it
-- with an audit event instead. Never modify sales, payments or cash here.
CREATE OR REPLACE FUNCTION public.pdv_order_has_confirmed_payment(_order jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(
  _order->>'status'<>'cancelado' AND _order->>'paymentStatus'='pago'
  AND coalesce(nullif(_order->>'balanceDue','')::numeric,0)<=0
  AND EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(_order->'payments','[]'::jsonb)) p
    WHERE nullif(trim(p->>'method'),'') IS NOT NULL AND coalesce(p->>'verification','')<>'unverified'
      AND coalesce(nullif(p->>'amount','')::numeric,0)>0)
  AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(_order->'payments','[]'::jsonb)) p
    WHERE p->>'verification'='unverified'),false)
$$;
REVOKE ALL ON FUNCTION public.pdv_order_has_confirmed_payment(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.pdv_receipt_settled_order(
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
    WHERE o->>'id'=linked AND public.pdv_order_has_confirmed_payment(o) LIMIT 1);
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
 IF cardinality(matches)=1 AND public.pdv_order_has_confirmed_payment(matches[1]) THEN RETURN matches[1]->>'id'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.pdv_receipt_settled_order(jsonb,text,uuid,text,timestamptz) FROM PUBLIC,anon,authenticated;


-- Close only a safely identified, fully settled order. A duplicate can be
-- archived only when the identical file/transaction was already resolved for
-- exactly this order and same normalized customer, with no contradictory match.
CREATE OR REPLACE FUNCTION public.pdv_receipt_settled_resolution(_snapshot jsonb, _receipt public.payment_receipts)
RETURNS TABLE(oid text,next_state text,receipt_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE matched text; paid jsonb; normalized text:=public.normalize_phone(_receipt.phone);
BEGIN
 IF _receipt.state NOT IN ('review','unverified') THEN RETURN; END IF;
 matched:=public.pdv_receipt_settled_order(_snapshot,_receipt.order_id,_receipt.request_id,_receipt.phone,_receipt.received_at);
 IF matched IS NULL THEN RETURN; END IF;
 SELECT o INTO paid FROM jsonb_array_elements(coalesce(_snapshot->'orders','[]'::jsonb)) o WHERE o->>'id'=matched LIMIT 1;
 IF coalesce(_receipt.reason,'') ILIKE 'Possível reutilização%' THEN
   IF normalized IS NULL OR NOT EXISTS(
    SELECT 1 FROM public.payment_receipts a
     WHERE a.id<>_receipt.id AND public.normalize_phone(a.phone)=normalized
      AND ((a.order_id=matched AND (a.state='confirmed' OR (a.state='archived' AND a.reason LIKE 'Pedido já quitado no PDV%')))
       OR (a.state IN ('review','unverified') AND coalesce(a.reason,'') NOT ILIKE 'Possível reutilização%'
        AND public.pdv_receipt_settled_order(_snapshot,a.order_id,a.request_id,a.phone,a.received_at)=matched))
      AND ((nullif(_receipt.file_hash,'') IS NOT NULL AND a.file_hash=_receipt.file_hash)
       OR (nullif(_receipt.transaction_id,'') IS NOT NULL AND a.transaction_id=_receipt.transaction_id))
   ) OR EXISTS(
    SELECT 1 FROM public.payment_receipts a
     WHERE a.id<>_receipt.id
      AND ((nullif(_receipt.file_hash,'') IS NOT NULL AND a.file_hash=_receipt.file_hash)
       OR (nullif(_receipt.transaction_id,'') IS NOT NULL AND a.transaction_id=_receipt.transaction_id))
      AND (public.normalize_phone(a.phone) IS DISTINCT FROM normalized OR (a.order_id IS NOT NULL AND a.order_id<>matched))
   ) THEN RETURN; END IF;
   RETURN QUERY SELECT matched,'archived'::text,'Comprovante repetido do mesmo pedido já quitado — arquivado sem nova baixa'::text;
 ELSIF public.pdv_order_has_confirmed_pix(paid) THEN
   RETURN QUERY SELECT matched,'confirmed'::text,'Pix já recebido no PDV — comprovante encerrado sem nova baixa'::text;
 ELSE
   RETURN QUERY SELECT matched,'archived'::text,'Pedido já quitado no PDV por outra forma de pagamento — arquivo encerrado sem confirmar Pix'::text;
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.pdv_receipt_settled_resolution(jsonb,public.payment_receipts) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.close_receipts_for_paid_orders()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE actor uuid:=auth.uid(); actor_label text;
BEGIN
 IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' OR NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE state IN ('review','unverified')) THEN RETURN NEW; END IF;
 SELECT coalesce(nullif(trim(display_name),''),'Equipe') INTO actor_label FROM public.profiles WHERE id=actor;
 WITH old_paid AS MATERIALIZED (
  SELECT o->>'id' AS id FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb)) o WHERE public.pdv_order_has_confirmed_payment(o)
 ), newly AS MATERIALIZED (
  SELECT n->>'id' AS id,public.normalize_phone(coalesce(nullif(trim(n->>'customerPhone'),''),
    (SELECT nullif(trim(d.phone),'') FROM public.delivery_orders d WHERE d.order_id=n->>'id' LIMIT 1),
    (SELECT nullif(trim(q.phone),'') FROM public.whatsapp_order_requests q WHERE q.order_id=n->>'id' LIMIT 1))) AS phone
  FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n
  WHERE public.pdv_order_has_confirmed_payment(n) AND NOT EXISTS(SELECT 1 FROM old_paid o WHERE o.id=n->>'id')
 ), eligible AS MATERIALIZED (
  SELECT r AS receipt FROM public.payment_receipts r
  LEFT JOIN public.whatsapp_order_requests q ON q.id=r.request_id
  WHERE r.state IN ('review','unverified')
    AND EXISTS(SELECT 1 FROM newly n WHERE n.id=coalesce(r.order_id,q.order_id)
      OR (r.order_id IS NULL AND r.request_id IS NULL AND r.received_at>=now()-interval '48 hours' AND n.phone=public.normalize_phone(r.phone)))
 ), candidates AS MATERIALIZED (
  SELECT (e.receipt).id,result.* FROM eligible e
  CROSS JOIN LATERAL public.pdv_receipt_settled_resolution(NEW.data,e.receipt) result
 ), closed AS (
  UPDATE public.payment_receipts r SET state=c.next_state,reviewed_at=now(),reviewed_by=coalesce(r.reviewed_by,actor),order_id=c.oid,reason=c.receipt_reason
  FROM candidates c WHERE r.id=c.id AND r.state IN ('review','unverified') RETURNING r.id,r.reason
 )
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
 SELECT id,'Comprovante encerrado pela baixa da comanda',reason,actor,coalesce(actor_label,'Equipe') FROM closed;
 RETURN NEW;
END $$;

-- Covers receipts received after settlement or linked after settlement, including
-- manual uploads. No polling, messages, or payment mutations.
CREATE OR REPLACE FUNCTION public.close_receipt_after_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snapshot jsonb; resolution record;
BEGIN
 IF NEW.state NOT IN ('review','unverified') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.order_id IS NOT DISTINCT FROM OLD.order_id AND NEW.request_id IS NOT DISTINCT FROM OLD.request_id THEN RETURN NEW; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 SELECT * INTO resolution FROM public.pdv_receipt_settled_resolution(snapshot,NEW);
 IF NOT FOUND THEN RETURN NEW; END IF;
 UPDATE public.payment_receipts SET state=resolution.next_state,reviewed_at=now(),reviewed_by=coalesce(reviewed_by,auth.uid()),
  order_id=resolution.oid,reason=resolution.receipt_reason WHERE id=NEW.id AND state IN ('review','unverified');
 IF FOUND THEN
  INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  VALUES(NEW.id,'Comprovante encerrado pela baixa da comanda',resolution.receipt_reason,auth.uid(),'Equipe');
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.close_receipt_after_link() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS close_receipt_after_link ON public.payment_receipts;
CREATE TRIGGER close_receipt_after_link AFTER INSERT OR UPDATE OF order_id,request_id ON public.payment_receipts
 FOR EACH ROW EXECUTE FUNCTION public.close_receipt_after_link();

-- Keep the inbound audit consistent with the file state after the insert trigger,
-- preserving the original validation and WhatsApp behavior.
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
  -- The insert trigger may have already archived an independently paid order.
  SELECT state,reason INTO final_state,_reason FROM public.payment_receipts WHERE id=rid;

  INSERT INTO public.payment_receipt_events(receipt_id,action,reason)
  VALUES(
    rid,
    CASE
      WHEN final_state='confirmed' THEN 'Comprovante encerrado — comanda já paga no PDV'
      WHEN final_state='archived' THEN 'Arquivo encerrado sem nova baixa'
      WHEN final_state='unverified' THEN 'Comprovante recebido — aguardando conferência'
      ELSE 'Comprovante precisa de conferência'
    END,
    _reason
  );

  UPDATE public.whatsapp_conversations SET attendance_status='needs_reply',awaiting_since=now() WHERE phone=mid.phone;
  RETURN rid;
END $function$
;

-- Manual linking to a paid order follows the same no-new-payment rule.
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
IF r.state IN ('unverified','confirmed','archived') THEN RETURN; END IF;
IF EXISTS(SELECT 1 FROM public.payment_receipts x WHERE x.id<>r.id AND ((r.file_hash IS NOT NULL AND x.file_hash=r.file_hash) OR (r.transaction_id IS NOT NULL AND x.transaction_id=r.transaction_id))) THEN RAISE EXCEPTION 'Comprovante já registrado: verificar reutilização'; END IF;
IF public.pdv_order_has_confirmed_payment(o) THEN
 IF public.pdv_receipt_settled_order(s,_order,r.request_id,r.phone,r.received_at) IS DISTINCT FROM _order THEN RAISE EXCEPTION 'Vínculo do comprovante não corresponde ao pedido quitado'; END IF;
 UPDATE public.payment_receipts SET order_id=_order,state=CASE WHEN public.pdv_order_has_confirmed_pix(o) THEN 'confirmed' ELSE 'archived' END,reviewed_at=now(),reviewed_by=auth.uid(),
  reason=CASE WHEN public.pdv_order_has_confirmed_pix(o) THEN 'Pix já recebido no PDV — comprovante encerrado sem nova baixa' ELSE 'Pedido já quitado no PDV por outra forma de pagamento — arquivo encerrado sem confirmar Pix' END WHERE id=r.id;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  SELECT id,'Comprovante encerrado pela baixa da comanda',reason,auth.uid(),'Equipe' FROM public.payment_receipts WHERE id=r.id;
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

-- Reconcile existing pending files, with exactly the same safeguards.
WITH candidates AS MATERIALIZED (
 SELECT r.id,resolution.* FROM public.payment_receipts r CROSS JOIN public.pdv_state s
 CROSS JOIN LATERAL public.pdv_receipt_settled_resolution(s.data,r) resolution
 WHERE s.id=1 AND r.state IN ('review','unverified')
), closed AS (
 UPDATE public.payment_receipts r SET state=c.next_state,reviewed_at=now(),order_id=c.oid,reason=c.receipt_reason
 FROM candidates c WHERE r.id=c.id AND r.state IN ('review','unverified') RETURNING r.id,r.reason
)
INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor_name)
SELECT id,'Comprovante encerrado pela baixa da comanda',reason,'Sistema' FROM closed;
