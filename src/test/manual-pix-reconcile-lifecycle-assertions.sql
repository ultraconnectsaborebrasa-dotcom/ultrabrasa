-- Run after 0231 and 0247 fixtures and assertions.
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(
 test_order('life-open','5573100200001'),test_order('life-cancel','5573100200002'),
 test_order('life-paid','5573100200003'),
 test_order('life-already-paid','5573100200004','pago','[{"method":"Dinheiro","amount":20}]'),
 test_order('life-already-cancel','5573100200005','pendente','[]','cancelado')
)) WHERE id=1;
INSERT INTO public.payment_receipts(phone,order_id,state,reason,storage_path) VALUES
 ('5573100200099',NULL,'review','manual','no-order-lifecycle.pdf'),
 ('5573100200098',NULL,'review','Possível reutilização de comprovante','no-order-duplicate.pdf'),
 ('5573100200001','life-open','review','manual','life-open.pdf'),
 ('5573100200002','life-cancel','review','manual','life-cancel.pdf'),
 ('5573100200003','life-paid','review','manual','life-paid.pdf'),
 ('5573100200004','life-already-paid','review','manual','life-already-paid.pdf'),
 ('5573100200005','life-already-cancel','review','manual','life-already-cancel.pdf');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.payment_receipts WHERE storage_path IN ('no-order-lifecycle.pdf','no-order-duplicate.pdf','life-already-paid.pdf','life-already-cancel.pdf') AND state='archived')<>4 THEN RAISE EXCEPTION 'File without actionable comanda not archived'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='no-order-duplicate.pdf' AND reason ILIKE '%possível reutilização%') THEN RAISE EXCEPTION 'Duplicate warning lost'; END IF;
 IF (SELECT count(*) FROM public.payment_receipts WHERE storage_path IN ('life-open.pdf','life-cancel.pdf','life-paid.pdf') AND state='review')<>3 THEN RAISE EXCEPTION 'Unpaid active orders improperly archived'; END IF;
END $$;
CREATE TEMP TABLE expected_lifecycle AS SELECT jsonb_build_object('orders',jsonb_build_array(
 test_order('life-open','5573100200001'),
 test_order('life-cancel','5573100200002','pendente','[]','cancelado'),
 test_order('life-paid','5573100200003','pago','[{"method":"Pix","amount":20}]'),
 test_order('life-already-paid','5573100200004','pago','[{"method":"Dinheiro","amount":20}]'),
 test_order('life-already-cancel','5573100200005','pendente','[]','cancelado')
)) AS data;
UPDATE public.pdv_state SET data=(SELECT data FROM expected_lifecycle) WHERE id=1;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='life-cancel.pdf' AND state='archived') THEN RAISE EXCEPTION 'Cancelled receipt still pending'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='life-paid.pdf' AND state='confirmed') THEN RAISE EXCEPTION 'Valid Pix did not close'; END IF;
 IF (SELECT data FROM public.pdv_state WHERE id=1) IS DISTINCT FROM (SELECT data FROM expected_lifecycle) THEN RAISE EXCEPTION 'Financial snapshot changed'; END IF;
END $$;
-- Before acceptance, suspend instead of losing a potentially valid attachment.
INSERT INTO public.whatsapp_order_requests(id,order_id,phone,status,created_at,quoted_total) VALUES
 ('00000000-0000-0000-0000-000000000091',NULL,'5573100200011','awaiting_acceptance',now(),20),
 ('00000000-0000-0000-0000-000000000092',NULL,'5573100200012','awaiting_acceptance',now(),20);
INSERT INTO public.payment_receipts(phone,request_id,state,reason,storage_path) VALUES
 ('5573100200011','00000000-0000-0000-0000-000000000091','review','manual','preaccept-life.pdf'),
 ('5573100200012','00000000-0000-0000-0000-000000000092','review','manual','precancel-life.pdf');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.payment_receipts WHERE storage_path IN ('preaccept-life.pdf','precancel-life.pdf') AND state='archived' AND reason LIKE 'Conferência suspensa —%')<>2 THEN RAISE EXCEPTION 'Pending requests not suspended'; END IF;
END $$;
UPDATE public.whatsapp_order_requests SET status='accepted',order_id='life-accepted' WHERE id='00000000-0000-0000-0000-000000000091';
UPDATE public.whatsapp_order_requests SET status='cancelled' WHERE id='00000000-0000-0000-0000-000000000092';
UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||jsonb_build_array(test_order('life-accepted','5573100200011'))) WHERE id=1;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='preaccept-life.pdf' AND state='review' AND order_id='life-accepted') THEN RAISE EXCEPTION 'Real unpaid comanda did not reactivate receipt'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='precancel-life.pdf' AND state='archived' AND reason LIKE 'Conferência encerrada — pedido cancelado%') THEN RAISE EXCEPTION 'Cancelled request did not close'; END IF;
END $$;
SELECT public.reopen_archived_receipt(id) FROM public.payment_receipts WHERE storage_path='no-order-duplicate.pdf';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='no-order-duplicate.pdf' AND reason LIKE 'Possível reutilização%' AND state='review') THEN RAISE EXCEPTION 'Manual reopening lost duplicate warning'; END IF;
END $$;
