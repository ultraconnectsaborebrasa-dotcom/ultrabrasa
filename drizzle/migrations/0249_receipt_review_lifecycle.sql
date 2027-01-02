-- Close conferences which are not actionable, without recording or changing payments.
-- A receipt pre-dating acceptance is suspended, and becomes reviewable if a real
-- unpaid comanda subsequently appears. An explicit manual archive stays archived.
CREATE OR REPLACE FUNCTION public.pdv_receipt_lifecycle_action(_snapshot jsonb, _receipt public.payment_receipts)
RETURNS TABLE(next_state text,next_reason text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE req public.whatsapp_order_requests; linked text; ord jsonb; why text;
 dup boolean:=coalesce(_receipt.reason,'') ILIKE '%possível reutilização%';
 suspended boolean:=_receipt.state='archived' AND coalesce(_receipt.reason,'') LIKE 'Conferência suspensa —%';
BEGIN
 IF _receipt.state NOT IN ('review','unverified') AND NOT suspended THEN RETURN; END IF;
 IF _receipt.request_id IS NOT NULL THEN
  SELECT * INTO req FROM public.whatsapp_order_requests WHERE id=_receipt.request_id;
 END IF;
 linked:=coalesce(_receipt.order_id,req.order_id);
 IF req.status IN ('cancelled','rejected','expired') THEN
  why:='Conferência encerrada — pedido cancelado ou recusado, sem confirmação financeira';
 ELSIF req.order_id IS NOT NULL AND _receipt.order_id IS NOT NULL AND req.order_id<>_receipt.order_id THEN
  why:='Conferência encerrada — vínculo conflitante, sem confirmação financeira';
 ELSIF linked IS NULL THEN
  IF req.id IS NOT NULL AND req.status IN ('awaiting_acceptance','accepted') THEN
   why:='Conferência suspensa — aguardando comanda';
  ELSE
   why:='Arquivo sem comanda — arquivado sem confirmação financeira';
  END IF;
 ELSE
  SELECT o INTO ord FROM jsonb_array_elements(coalesce(_snapshot->'orders','[]'::jsonb)) o WHERE o->>'id'=linked LIMIT 1;
  IF ord IS NULL THEN
   why:='Conferência suspensa — comanda não localizada';
  ELSIF ord->>'status'='cancelado' THEN
   why:='Conferência encerrada — comanda cancelada, sem confirmação financeira';
  ELSIF public.pdv_order_has_confirmed_payment(ord) OR
      (ord->>'paymentStatus'='pago' AND coalesce(nullif(ord->>'balanceDue','')::numeric,0)<=0
       AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(ord->'payments','[]'::jsonb)) p WHERE p->>'verification'='unverified')) THEN
   -- The existing 0247 triggers still confirm legitimate Pix first. This fallback
   -- archives only; it never turns conflicting evidence into a bank confirmation.
   why:='Conferência encerrada — comanda paga no PDV, sem nova confirmação financeira';
  ELSIF suspended THEN
   RETURN QUERY SELECT 'review'::text,CASE WHEN dup THEN 'Possível reutilização de comprovante — conferir manualmente' ELSE 'Comanda vinculada e ainda não quitada — conferir comprovante' END;
   RETURN;
  ELSE RETURN;
  END IF;
 END IF;
 IF dup THEN why:=why||' (possível reutilização)'; END IF;
 IF _receipt.state='archived' AND _receipt.reason IS NOT DISTINCT FROM why THEN RETURN; END IF;
 RETURN QUERY SELECT 'archived'::text,why;
END $$;
REVOKE ALL ON FUNCTION public.pdv_receipt_lifecycle_action(jsonb,public.payment_receipts) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.pdv_apply_receipt_lifecycle(_snapshot jsonb,_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.payment_receipts; result record;
BEGIN
 SELECT * INTO r FROM public.payment_receipts WHERE id=_id;
 IF r.id IS NULL THEN RETURN; END IF;
 SELECT * INTO result FROM public.pdv_receipt_lifecycle_action(_snapshot,r);
 IF NOT FOUND THEN RETURN; END IF;
 UPDATE public.payment_receipts SET state=result.next_state,reason=result.next_reason,
   reviewed_at=CASE WHEN result.next_state='archived' THEN now() ELSE NULL END,
   reviewed_by=CASE WHEN result.next_state='archived' THEN coalesce(reviewed_by,auth.uid()) ELSE NULL END
 WHERE id=r.id AND state=r.state AND reason IS NOT DISTINCT FROM r.reason
  AND order_id IS NOT DISTINCT FROM r.order_id AND request_id IS NOT DISTINCT FROM r.request_id;
 IF FOUND THEN
  INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  VALUES(r.id,CASE WHEN result.next_state='archived' THEN 'Conferência encerrada automaticamente' ELSE 'Conferência reativada — comanda em aberto' END,result.next_reason,auth.uid(),'Sistema');
 END IF;
END $$;
REVOKE ALL ON FUNCTION public.pdv_apply_receipt_lifecycle(jsonb,uuid) FROM PUBLIC,anon,authenticated;

-- AFTER triggers run in alphabetical order; keep the existing Pix reconciliation
-- first, then apply this archive-only lifecycle rule to the persisted receipt.
CREATE OR REPLACE FUNCTION public.zz_receipt_lifecycle_after_link()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s jsonb;
BEGIN
 IF TG_OP='UPDATE' AND NEW.order_id IS NOT DISTINCT FROM OLD.order_id AND NEW.request_id IS NOT DISTINCT FROM OLD.request_id THEN RETURN NEW; END IF;
 IF NEW.state NOT IN ('review','unverified') AND NOT (NEW.state='archived' AND coalesce(NEW.reason,'') LIKE 'Conferência suspensa —%') THEN RETURN NEW; END IF;
 SELECT data INTO s FROM public.pdv_state WHERE id=1;
 PERFORM public.pdv_apply_receipt_lifecycle(s,NEW.id);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.zz_receipt_lifecycle_after_link() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS zz_receipt_lifecycle_after_link ON public.payment_receipts;
CREATE TRIGGER zz_receipt_lifecycle_after_link AFTER INSERT OR UPDATE OF order_id,request_id ON public.payment_receipts
 FOR EACH ROW EXECUTE FUNCTION public.zz_receipt_lifecycle_after_link();

CREATE OR REPLACE FUNCTION public.zz_receipt_lifecycle_after_order_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE rid uuid;
BEGIN
 IF NEW.id<>1 OR NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
 -- Only actionable receipts or suspended receipts already linked to a comanda.
 -- No work for unrelated archived history and no polling.
 FOR rid IN WITH present AS MATERIALIZED (
   SELECT o->>'id' AS id FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) o
  ) SELECT r.id FROM public.payment_receipts r WHERE r.state IN ('review','unverified')
   OR (r.state='archived' AND r.reason LIKE 'Conferência suspensa —%' AND EXISTS(SELECT 1 FROM present p WHERE p.id=r.order_id))
 LOOP PERFORM public.pdv_apply_receipt_lifecycle(NEW.data,rid); END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.zz_receipt_lifecycle_after_order_change() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS zz_receipt_lifecycle_after_order_change ON public.pdv_state;
CREATE TRIGGER zz_receipt_lifecycle_after_order_change AFTER UPDATE ON public.pdv_state
 FOR EACH ROW EXECUTE FUNCTION public.zz_receipt_lifecycle_after_order_change();

-- Preserve the original acceptance linkage, including temporarily archived files,
-- and handle request cancellation/rejection even before a comanda exists.
CREATE OR REPLACE FUNCTION public.receipt_after_order_acceptance()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snapshot jsonb; rid uuid;
BEGIN
 IF NEW.status IS NOT DISTINCT FROM OLD.status AND NEW.order_id IS NOT DISTINCT FROM OLD.order_id THEN RETURN NEW; END IF;
 IF NEW.status='accepted' AND NEW.order_id IS NOT NULL THEN
  UPDATE public.payment_receipts SET order_id=NEW.order_id
  WHERE request_id=NEW.id AND order_id IS NULL
   AND (state IN ('review','unverified') OR (state='archived' AND reason LIKE 'Conferência suspensa —%'));
 END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 FOR rid IN SELECT id FROM public.payment_receipts WHERE request_id=NEW.id AND
  (state IN ('review','unverified') OR (state='archived' AND reason LIKE 'Conferência suspensa —%'))
 LOOP PERFORM public.pdv_apply_receipt_lifecycle(snapshot,rid); END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.receipt_after_order_acceptance() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS receipt_acceptance ON public.whatsapp_order_requests;
CREATE TRIGGER receipt_acceptance AFTER UPDATE OF status,order_id ON public.whatsapp_order_requests
 FOR EACH ROW EXECUTE FUNCTION public.receipt_after_order_acceptance();

-- Reopening is a deliberate human exception for linking a historical file;
-- restore its duplicate warning instead of silently making it a valid receipt.
CREATE OR REPLACE FUNCTION public.reopen_archived_receipt(_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742019);
 UPDATE public.payment_receipts SET state='review',reviewed_at=NULL,reviewed_by=NULL,
  reason=CASE WHEN coalesce(reason,'') ILIKE '%possível reutilização%' THEN 'Possível reutilização de comprovante — conferir manualmente' ELSE reason END
 WHERE id=_id AND state='archived';
 IF NOT FOUND THEN RAISE EXCEPTION 'Arquivo não está arquivado'; END IF;
 INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
 VALUES(_id,'Reaberto para conferência','Solicitação da equipe; nenhum pagamento alterado',auth.uid(),'Equipe');
END $$;
REVOKE ALL ON FUNCTION public.reopen_archived_receipt(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reopen_archived_receipt(uuid) TO authenticated;

-- Backfill the remaining actionable queue without changing any financial record.
DO $$ DECLARE r record; s jsonb; BEGIN
 SELECT data INTO s FROM public.pdv_state WHERE id=1;
 FOR r IN SELECT id FROM public.payment_receipts WHERE state IN ('review','unverified')
 LOOP PERFORM public.pdv_apply_receipt_lifecycle(s,r.id); END LOOP;
END $$;
