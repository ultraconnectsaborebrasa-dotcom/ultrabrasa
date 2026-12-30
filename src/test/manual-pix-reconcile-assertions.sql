-- Fully paid manual Pix closes linked receipts, never repeats a payment.
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
CREATE FUNCTION test_order(i text,ph text,pay text DEFAULT 'pendente',p jsonb DEFAULT '[]'::jsonb,st text DEFAULT 'cozinha',balance numeric DEFAULT 0)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('id',i,'status',st,'customerPhone',ph,'paymentStatus',pay,'payments',p,'balanceDue',balance,'createdAt',floor(extract(epoch FROM now())*1000))
$$;
INSERT INTO public.pdv_state(id,data) VALUES(2,'{}');
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(
 test_order('linked','5573111111111'),test_order('phone','5573222222222'),
 test_order('multiple','5573333333333'),test_order('other','5573333333333'),
 test_order('partial','5573444444444'),test_order('card','5573555555555'),
 test_order('cancelled','5573666666666','pendente','[]','cancelado'),
 test_order('duplicate','5573777777777'),test_order('late','5573888888888')
)) WHERE id=1;
INSERT INTO public.payment_receipts(phone,order_id,state,reason) VALUES
 ('5573111111111','linked','review','manual'),('5573222222222',NULL,'review','manual'),
 ('5573333333333',NULL,'review','manual'),('5573444444444','partial','unverified','manual'),
 ('5573555555555','card','review','manual'),('5573666666666','cancelled','review','manual'),
 ('5573777777777','duplicate','review','Possível reutilização de comprovante'),
 ('5573999999999',NULL,'review','manual');
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(
 test_order('linked','5573111111111','pago','[{"method":"Pix","amount":20}]'),
 test_order('phone','5573222222222','pago','[{"method":"Pix","amount":20}]'),
 test_order('multiple','5573333333333','pago','[{"method":"Pix","amount":20}]'),test_order('other','5573333333333'),
 test_order('partial','5573444444444','pendente','[{"method":"Pix","amount":10}]'),
 test_order('card','5573555555555','pago','[{"method":"Crédito","amount":20}]'),
 test_order('cancelled','5573666666666','pago','[{"method":"Pix","amount":20}]','cancelado'),
 test_order('duplicate','5573777777777','pago','[{"method":"Pix","amount":20}]'),
 test_order('late','5573888888888','pago','[{"method":"Pix","amount":20}]')
)) WHERE id=1;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.payment_receipts WHERE state='confirmed')<>2 OR
  NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE state='confirmed' AND order_id='phone') OR
  NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE state='unverified' AND order_id='partial') THEN
  RAISE EXCEPTION 'Incorrect match for confirmed, partial, cancelled, card, ambiguous or duplicate receipt';
 END IF;
 IF (SELECT count(*) FROM public.payment_receipt_events)<>2 THEN RAISE EXCEPTION 'Missing audit'; END IF;
END $$;
-- Receipt after payment, inbound recorded through original service RPC.
INSERT INTO public.whatsapp_messages VALUES('00000000-0000-0000-0000-000000000009','5573888888888','in');
SELECT public.record_payment_receipt('00000000-0000-0000-0000-000000000009','test.pdf','hash','{"isPixReceipt":false,"state":"unknown"}',NULL,false,'manual');
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE phone='5573888888888' AND state='confirmed' AND order_id='late') THEN RAISE EXCEPTION 'Late receipt remains pending'; END IF;
 IF (SELECT jsonb_array_length(o->'payments') FROM public.pdv_state,jsonb_array_elements(data->'orders') o WHERE id=1 AND o->>'id'='linked')<>1 THEN RAISE EXCEPTION 'Duplicated payment'; END IF;
 IF public.pdv_order_has_confirmed_pix(test_order('test','1','pago','[{"method":"Pix","amount":20,"verification":"unverified"}]')) OR
    public.pdv_order_has_confirmed_pix(test_order('test','1','pago','[{"method":"Pix","amount":20}]','cozinha',1)) THEN RAISE EXCEPTION 'Unverified/outstanding balance accepted'; END IF;
END $$;
-- Archive is not payment confirmation, and can be reopened.
SELECT public.archive_unlinked_receipt(id) FROM public.payment_receipts WHERE phone='5573999999999';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE phone='5573999999999' AND state='archived') THEN RAISE EXCEPTION 'Archive failed'; END IF;
END $$;
DO $$ BEGIN
 BEGIN
  PERFORM public.confirm_receipt_without_order(id) FROM public.payment_receipts WHERE phone='5573999999999';
  RAISE EXCEPTION 'Archive unexpectedly confirmed by stale client';
 EXCEPTION WHEN OTHERS THEN
  IF SQLERRM NOT LIKE 'Reabra o comprovante arquivado%' THEN RAISE; END IF;
 END;
END $$;
SELECT public.reopen_archived_receipt(id) FROM public.payment_receipts WHERE phone='5573999999999';
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.payment_receipts WHERE phone='5573999999999' AND state='review') THEN RAISE EXCEPTION 'Reopen failed'; END IF;
END $$;
