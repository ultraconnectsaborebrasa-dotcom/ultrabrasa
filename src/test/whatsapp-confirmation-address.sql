-- Exercise the installed confirmation RPC; rollback every fixture, without messages or sales.
DO $test$
DECLARE street text; rid uuid; d jsonb; req jsonb; n integer;
BEGIN
 BEGIN
  INSERT INTO public.whatsapp_conversations(phone,name) VALUES('5511999900205','Teste Endereço');
  FOREACH street IN ARRAY ARRAY['Caminho 5','BR-101','R das Flores','Rua das Flores','perto do mercado'] LOOP
   d=jsonb_build_object('customer','Teste Endereço','type','Delivery','items',jsonb_build_array(jsonb_build_object('productId','test-marmita','qty',1)),'address',jsonb_build_object('street',street,'number','2','neighborhood','Vila Olímpia'),'payment','Pix','summarySent',true,'quotedTotal',19.9);
   req=jsonb_build_object('customer','Teste Endereço','type','Delivery','items',jsonb_build_array(jsonb_build_object('productId','test-marmita','qty',1,'quotedPrice',19.9)),'delivery',jsonb_build_object('address',d->'address','paymentMethod','Pix'));
   UPDATE public.whatsapp_conversations SET draft=d,draft_version=5,automation_paused=false WHERE phone='5511999900205';
   rid=public.wa_confirm_request('5511999900205','test-address-'||street,5,req,19.9);
   IF street='perto do mercado' THEN
    IF rid IS NOT NULL THEN RAISE EXCEPTION 'Invalid address accepted'; END IF;
   ELSE
    IF rid IS NULL THEN RAISE EXCEPTION 'Valid address refused: %',street; END IF;
    UPDATE public.whatsapp_conversations SET automation_paused=false,draft_version=5 WHERE phone='5511999900205';
    IF public.wa_confirm_request('5511999900205','test-repeat-'||street,5,req,19.9) IS DISTINCT FROM rid THEN RAISE EXCEPTION 'Duplicate request'; END IF;
    UPDATE public.whatsapp_order_requests SET status='cancelled' WHERE id=rid;
   END IF;
  END LOOP;
  UPDATE public.whatsapp_conversations SET automation_paused=true WHERE phone='5511999900205';
  IF public.wa_confirm_request('5511999900205','test-paused',5,req,19.9) IS NOT NULL THEN RAISE EXCEPTION 'Human pause bypassed'; END IF;
  SELECT count(*) INTO n FROM public.whatsapp_order_requests WHERE phone='5511999900205';
  IF n<>4 THEN RAISE EXCEPTION 'Wrong number of valid requests: %',n; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback test fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'TEST_OK: Caminho, BR, R, Rua, invalid address, idempotency and human pause; all fixtures rolled back';
 END;
END $test$;
