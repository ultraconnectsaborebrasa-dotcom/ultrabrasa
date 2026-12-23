-- Insert exercises the installed trigger; the inner exception rolls back all test rows.
DO $test$
DECLARE result jsonb; key text := 'accepted:pdv:test-' || gen_random_uuid();
BEGIN
 BEGIN
  INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload,next_attempt_at)
  VALUES(key,'5573999999999','text',jsonb_build_object('orderId',gen_random_uuid()::text,'automatic',false),now()+interval '1 day')
  RETURNING payload INTO result;
  IF result->'pixPrompt' IS DISTINCT FROM 'false'::jsonb THEN
   RAISE EXCEPTION 'Invalid Pix flag: %', result;
  END IF;
  IF EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE dedup_key=key||':pix-key') THEN
   RAISE EXCEPTION 'Unexpected Pix charge';
  END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback successful test';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 RAISE NOTICE 'TEST_OK: PDV confirmation has false Pix flag, no Pix charge, all test rows rolled back';
END $test$;
