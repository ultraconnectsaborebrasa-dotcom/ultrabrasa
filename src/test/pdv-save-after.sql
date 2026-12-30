DO $$ DECLARE c record;r public.pdv_state;t timestamptz;want record; actual_count bigint; BEGIN
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 FOR c IN SELECT * FROM cases ORDER BY id LOOP
  DELETE FROM public.pdv_state;INSERT INTO public.pdv_state(id,data,revision) VALUES(1,c.prior,10);TRUNCATE public.test_trigger_log;
  t:=clock_timestamp();r:=public.save_pdv_state(c.proposed,10);
  IF c.id='large' THEN INSERT INTO timings VALUES('after',extract(epoch FROM clock_timestamp()-t)*1000);END IF;
  SELECT * INTO want FROM expected WHERE id=c.id;SELECT count(*) INTO actual_count FROM public.test_trigger_log;
  IF r.data IS DISTINCT FROM want.data OR r.revision IS DISTINCT FROM want.revision OR actual_count IS DISTINCT FROM want.trigger_count THEN RAISE EXCEPTION 'Output or trigger differs for %',c.id;END IF;
  PERFORM public.test_save_errors();
 END LOOP;
 IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid='public.save_pdv_state(jsonb,integer)'::regprocedure AND a.grantee=0 AND a.privilege_type='EXECUTE') OR NOT has_function_privilege('authenticated','public.save_pdv_state(jsonb,integer)','EXECUTE') THEN RAISE EXCEPTION 'Grants changed';END IF;
END $$;
SELECT phase,round(ms,3) AS execution_ms FROM timings ORDER BY phase DESC;
SELECT count(*) AS equivalent_cases FROM expected;
