-- Exercita a fila real do PDV; o bloco termina desfazendo todos os dados de teste.
DO $test$
DECLARE base jsonb; pix_id text := 'test-pdv-pix-' || gen_random_uuid(); cash_id text := 'test-pdv-cash-' || gen_random_uuid(); paid_id text := 'test-pdv-paid-' || gen_random_uuid(); total integer;
BEGIN
 BEGIN
  UPDATE public.whatsapp_settings SET business=jsonb_set(coalesce(business,'{}'::jsonb),'{pixKey}','"73982423404"'::jsonb,true) WHERE id=1;
  CREATE TEMP TABLE pdv_pix_confirmation_fixture(data jsonb);
  CREATE TRIGGER test_pdv_pix_confirmation AFTER UPDATE OF data ON pdv_pix_confirmation_fixture
   FOR EACH ROW EXECUTE FUNCTION public.queue_pdv_order_confirmation();
  INSERT INTO pdv_pix_confirmation_fixture VALUES ('{"orders":[]}');
  base=jsonb_build_object('number',999901,'source','desktop','status','cozinha','customer','Cliente teste Pix','customerPhone','5511999988776','createdAt',extract(epoch from now())*1000,'payments','[]'::jsonb);

  UPDATE pdv_pix_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base||jsonb_build_object('id',pix_id,'delivery',jsonb_build_object('paymentMethod','Pix'))));
  SELECT count(*) INTO total FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:'||pix_id;
  IF total<>1 THEN RAISE EXCEPTION 'Confirmação PDV Pix não foi agendada'; END IF;
  SELECT count(*) INTO total FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:'||pix_id||':pix-key';
  IF total<>1 THEN RAISE EXCEPTION 'Chave Pix PDV não foi agendada'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.whatsapp_jobs pix JOIN public.whatsapp_jobs conf ON conf.dedup_key='accepted:pdv:'||pix_id
   WHERE pix.dedup_key='accepted:pdv:'||pix_id||':pix-key' AND pix.next_attempt_at>conf.next_attempt_at AND pix.payload->>'pixPrompt'='true') THEN
   RAISE EXCEPTION 'Chave Pix deve ser agendada depois da confirmação';
  END IF;

  UPDATE pdv_pix_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base||jsonb_build_object('id',pix_id,'status','pronto','note','Editado','delivery',jsonb_build_object('paymentMethod','Pix'))));
  SELECT count(*) INTO total FROM public.whatsapp_jobs WHERE dedup_key IN ('accepted:pdv:'||pix_id,'accepted:pdv:'||pix_id||':pix-key');
  IF total<>2 THEN RAISE EXCEPTION 'Edição duplicou confirmação ou chave Pix'; END IF;

  UPDATE pdv_pix_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base||jsonb_build_object('id',cash_id,'delivery',jsonb_build_object('paymentMethod','Dinheiro'))));
  IF EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:'||cash_id||':pix-key') THEN RAISE EXCEPTION 'Dinheiro não pode gerar cobrança Pix'; END IF;

  UPDATE pdv_pix_confirmation_fixture SET data=jsonb_build_object('orders',jsonb_build_array(base||jsonb_build_object('id',paid_id,'paymentStatus','pago','payments','[{"method":"Pix","amount":19.9}]'::jsonb,'delivery',jsonb_build_object('paymentMethod','Pix'))));
  IF EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE dedup_key='accepted:pdv:'||paid_id||':pix-key') THEN RAISE EXCEPTION 'Comanda já paga não pode gerar nova cobrança Pix'; END IF;

  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'TEST_OK: PDV Pix agenda uma confirmação e uma chave, sem duplicar, sem Dinheiro e sem cobrar pagamento já baixado';
 END;
END $test$;
