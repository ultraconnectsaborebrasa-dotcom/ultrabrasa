-- Installed trigger regression test; fixtures are rolled back, no message is sent.
DO $test$
DECLARE oid text; prefix text; first_key text; second_key text; total integer;
BEGIN
 BEGIN
  INSERT INTO public.whatsapp_conversations(phone,name) VALUES('5511999900101','Teste confirmação') ON CONFLICT DO NOTHING;
  FOREACH prefix IN ARRAY ARRAY['pdv:',''] LOOP
   oid='test-confirmation-dedup-'||gen_random_uuid();
   first_key='accepted:'||prefix||oid;
   second_key='accepted:'||CASE WHEN prefix='' THEN 'pdv:' ELSE '' END||oid;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
   VALUES(first_key,'5511999900101','text',jsonb_build_object('orderId',oid,'automatic',false),now()+interval '1 day') ON CONFLICT DO NOTHING;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
   VALUES(second_key,'5511999900101','text',jsonb_build_object('orderId',oid,'automatic',false),now()+interval '1 day') ON CONFLICT DO NOTHING;
   SELECT count(*) INTO total FROM public.whatsapp_jobs WHERE dedup_key IN(first_key,second_key);
   IF total<>1 THEN RAISE EXCEPTION 'Duplicate confirmation: %',prefix; END IF;
   UPDATE public.whatsapp_jobs SET state='completed' WHERE dedup_key=first_key;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
   VALUES(second_key,'5511999900101','text',jsonb_build_object('orderId',oid,'automatic',false),now()+interval '1 day') ON CONFLICT DO NOTHING;
   SELECT count(*) INTO total FROM public.whatsapp_jobs WHERE dedup_key IN(first_key,second_key);
   IF total<>1 THEN RAISE EXCEPTION 'Already sent confirmation repeated'; END IF;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
   VALUES(first_key||':pix-key','5511999900101','text',jsonb_build_object('orderId',oid,'automatic',false),now()+interval '1 day') ON CONFLICT DO NOTHING;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
   VALUES(second_key||':pix-key','5511999900101','text',jsonb_build_object('orderId',oid,'automatic',false),now()+interval '1 day') ON CONFLICT DO NOTHING;
   SELECT count(*) INTO total FROM public.whatsapp_jobs WHERE dedup_key IN(first_key||':pix-key',second_key||':pix-key');
   IF total<>1 THEN RAISE EXCEPTION 'Separate Pix key missing or duplicated'; END IF;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
   VALUES('manual:'||oid,'5511999900101','text',jsonb_build_object('orderId',oid,'automatic',false),now()+interval '1 day');
   IF NOT EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE dedup_key='manual:'||oid) THEN RAISE EXCEPTION 'Manual message blocked'; END IF;
  END LOOP;
  RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='rollback fixtures';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'TEST_OK: both insertion orders, sent confirmation, single separate Pix key, manual replies and distinct orders; fixtures rolled back';
 END;
END $test$;