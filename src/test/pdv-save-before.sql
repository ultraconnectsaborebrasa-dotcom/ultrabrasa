DO $$ DECLARE c record;r public.pdv_state;t timestamptz; BEGIN
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 FOR c IN SELECT * FROM cases ORDER BY id LOOP
  DELETE FROM public.pdv_state;INSERT INTO public.pdv_state(id,data,revision) VALUES(1,c.prior,10);TRUNCATE public.test_trigger_log;
  t:=clock_timestamp();r:=public.save_pdv_state(c.proposed,10);
  IF c.id='large' THEN INSERT INTO timings VALUES('before',extract(epoch FROM clock_timestamp()-t)*1000);END IF;
  INSERT INTO expected SELECT c.id,r.data,r.revision,count(*) FROM public.test_trigger_log;
  PERFORM public.test_save_errors();
 END LOOP;
END $$;