-- Previous migration's assertions run first; its paid-card receipt is backfilled.
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE order_id='card' AND state='archived' AND reason LIKE 'Pedido já quitado no PDV%') THEN RAISE EXCEPTION 'Paid card backfill failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE order_id='partial' AND state='unverified') THEN RAISE EXCEPTION 'Partial payment closed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE order_id='duplicate' AND state='review') THEN RAISE EXCEPTION 'Unknown duplicate closed'; END IF;
END $$;

-- Orders with unique normalized phones, linked and unlinked, and unsafe cases.
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(
 test_order('cash','5573100100001'),test_order('cash-phone','5573100100002'),
 test_order('card-new','5573100100003'),test_order('dupe-new','5573100100004'),
 test_order('reuse-new','5573100100005'),test_order('reuse-other','5573100100006'),
 test_order('partial-new','5573100100007'),test_order('unverified-new','5573100100008'),
 test_order('cancelled-new','5573100100009'),test_order('ambig-a','5573100100010'),test_order('ambig-b','5573100100010'),
 test_order('balance-new','5573100100011'),test_order('late-cash','5573100100012')
)) WHERE id=1;
INSERT INTO public.payment_receipts(phone,order_id,state,reason,file_hash,storage_path) VALUES
 ('5573100100001','cash','review','manual',NULL,'cash.pdf'),
 ('5573100100002',NULL,'review','manual',NULL,'cash-phone.pdf'),
 ('5573100100003','card-new','review','manual',NULL,'card.pdf'),
 ('5573100100004','dupe-new','review','manual','same-order','original.pdf'),
 ('5573100100004',NULL,'review','Possível reutilização de comprovante','same-order','copy.pdf'),
 ('5573100100005','reuse-new','review','manual','other-customer','original.pdf'),
 ('5573100100006','reuse-other','review','Possível reutilização de comprovante','other-customer','copy.pdf'),
 ('5573100100007','partial-new','review','manual',NULL,'partial.pdf'),
 ('5573100100008','unverified-new','unverified','manual',NULL,'unverified.pdf'),
 ('5573100100009','cancelled-new','review','manual',NULL,'cancelled.pdf'),
 ('5573100100010',NULL,'review','manual',NULL,'ambiguous.pdf'),
 ('5573100100011','balance-new','review','manual',NULL,'balance.pdf');
CREATE TEMP TABLE expected_settlement AS SELECT jsonb_build_object('orders',jsonb_build_array(
 test_order('cash','5573100100001','pago','[{"method":"Dinheiro","amount":20}]'),
 test_order('cash-phone','5573100100002','pago','[{"method":"Dinheiro","amount":20}]'),
 test_order('card-new','5573100100003','pago','[{"method":"Débito","amount":20}]'),
 test_order('dupe-new','5573100100004','pago','[{"method":"Pix","amount":20}]'),
 test_order('reuse-new','5573100100005','pago','[{"method":"Pix","amount":20}]'),
 test_order('reuse-other','5573100100006','pago','[{"method":"Pix","amount":20}]'),
 test_order('partial-new','5573100100007','pendente','[{"method":"Pix","amount":10}]'),
 test_order('unverified-new','5573100100008','pago','[{"method":"Pix","amount":20,"verification":"unverified"}]'),
 test_order('cancelled-new','5573100100009','pago','[{"method":"Dinheiro","amount":20}]','cancelado'),
 test_order('ambig-a','5573100100010','pago','[{"method":"Dinheiro","amount":20}]'),test_order('ambig-b','5573100100010'),
 test_order('balance-new','5573100100011','pago','[{"method":"Dinheiro","amount":10}]','cozinha',10),
 test_order('late-cash','5573100100012','pago','[{"method":"Dinheiro","amount":20}]')
)) AS data;
UPDATE public.pdv_state SET data=(SELECT data FROM expected_settlement) WHERE id=1;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.payment_receipts WHERE order_id IN ('cash','cash-phone','card-new') AND state='archived')<>3 THEN RAISE EXCEPTION 'Non-Pix settlement closure failed'; END IF;
 IF (SELECT count(*) FROM public.payment_receipts WHERE order_id='dupe-new' AND state='archived')<>1 OR
    (SELECT count(*) FROM public.payment_receipts WHERE order_id='dupe-new' AND state='confirmed')<>1 THEN RAISE EXCEPTION 'Same order duplicate not archived safely'; END IF;
 IF (SELECT count(*) FROM public.payment_receipts WHERE order_id IN ('reuse-other','partial-new','unverified-new','cancelled-new','balance-new') AND state IN ('review','unverified'))<>5 THEN RAISE EXCEPTION 'Unsafe closure'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE phone='5573100100010' AND state='review') THEN RAISE EXCEPTION 'Ambiguous phone closed'; END IF;
 IF (SELECT data FROM public.pdv_state WHERE id=1) IS DISTINCT FROM (SELECT data FROM expected_settlement) THEN RAISE EXCEPTION 'Payment snapshot changed'; END IF;
END $$;

-- Late receipt via original inbound RPC, and a repeated copy of an already paid Pix.
INSERT INTO public.whatsapp_messages VALUES('00000000-0000-0000-0000-000000000020','5573100100012','in');
SELECT public.record_payment_receipt('00000000-0000-0000-0000-000000000020','late.pdf','late-cash-hash','{"isPixReceipt":false}',NULL,false,'manual');
INSERT INTO public.payment_receipts(phone,order_id,state,reason,file_hash,storage_path) VALUES
 ('5573100100004',NULL,'review','Possível reutilização de comprovante','same-order','late-copy.pdf'),
 ('5573100100012',NULL,'review','manual','late-manual-hash','late-manual.pdf');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE order_id='late-cash' AND file_hash='late-cash-hash' AND state='archived') THEN RAISE EXCEPTION 'Late inbound cash file not closed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='late-copy.pdf' AND order_id='dupe-new' AND state='archived') THEN RAISE EXCEPTION 'Late duplicate not archived'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE storage_path='late-manual.pdf' AND state='archived') THEN RAISE EXCEPTION 'Late manual file not closed'; END IF;
 IF EXISTS(SELECT 1 FROM public.payment_receipt_events e JOIN public.payment_receipts r ON e.receipt_id=r.id WHERE r.file_hash='late-cash-hash' AND e.action='Comprovante precisa de conferência') THEN RAISE EXCEPTION 'Misleading audit'; END IF;
 IF (SELECT data FROM public.pdv_state WHERE id=1) IS DISTINCT FROM (SELECT data FROM expected_settlement) THEN RAISE EXCEPTION 'Late file changed payments'; END IF;
END $$;
