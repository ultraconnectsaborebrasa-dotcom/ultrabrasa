BEGIN;
DO $$
DECLARE phone_fixture text='5599990000170'; n integer; target timestamptz; captured timestamptz=now()-interval '1 minute';
BEGIN
 IF public.wa_next_service_shift('2026-12-13 23:00-03') IS DISTINCT FROM timestamptz '2026-12-14 09:00-03' THEN RAISE EXCEPTION 'night closure must return next morning 09:00'; END IF;
 IF public.wa_next_service_shift('2026-12-14 08:59-03') IS DISTINCT FROM timestamptz '2026-12-14 09:00-03' THEN RAISE EXCEPTION 'before morning return'; END IF;
 IF public.wa_next_service_shift('2026-12-14 09:00-03') IS DISTINCT FROM timestamptz '2026-12-14 18:00-03' THEN RAISE EXCEPTION 'morning stock closure returns in evening 18:00'; END IF;
 IF public.wa_next_service_shift('2026-12-14 18:00-03') IS DISTINCT FROM timestamptz '2026-12-15 09:00-03' THEN RAISE EXCEPTION 'evening stock closure returns next morning 09:00'; END IF;
 IF public.wa_service_return_window('2026-12-14 09:00-03','2026-12-13 22:15-03','2026-12-14 08:59-03') THEN RAISE EXCEPTION 'never before next shift'; END IF;
 IF NOT public.wa_service_return_window('2026-12-14 09:00-03','2026-12-13 22:15-03','2026-12-14 09:00-03') THEN RAISE EXCEPTION 'opening is inclusive'; END IF;
 IF public.wa_service_return_window('2026-12-14 09:00-03','2026-12-13 22:15-03','2026-12-14 15:30-03') THEN RAISE EXCEPTION 'morning shift end is exclusive'; END IF;
 IF NOT public.wa_service_return_window('2026-12-14 18:00-03','2026-12-14 13:00-03','2026-12-14 23:29:59-03') THEN RAISE EXCEPTION 'last evening second allowed'; END IF;
 IF public.wa_service_return_window('2026-12-14 18:00-03','2026-12-14 13:00-03','2026-12-14 23:30-03') THEN RAISE EXCEPTION 'evening shift end is exclusive'; END IF;
 IF public.wa_service_return_window('2026-12-14 09:00-03','2026-12-13 09:00-03','2026-12-14 09:00-03') THEN RAISE EXCEPTION '24 hours is exclusive'; END IF;
 IF public.wa_service_return_window('2026-12-14 09:00-03','2026-12-14 09:01-03','2026-12-14 09:00-03') THEN RAISE EXCEPTION 'future inbound cannot qualify'; END IF;
 IF EXISTS(SELECT 1 FROM public.whatsapp_conversations WHERE phone=phone_fixture) THEN RAISE EXCEPTION 'fixture already exists'; END IF;
 UPDATE public.whatsapp_settings SET auto_reply_enabled=true,business=jsonb_set(business,'{stockExhausted}','true') WHERE id=1;
 INSERT INTO public.whatsapp_conversations(phone,last_inbound_at) VALUES(phone_fixture,captured);
 SELECT count(*),min(target_shift) INTO n,target FROM public.whatsapp_service_returns WHERE phone=phone_fixture;
 IF n<1 OR n>2 OR target IS DISTINCT FROM public.wa_next_service_shift(captured) THEN RAISE EXCEPTION 'capture must persist the exact next shift and optional second shift within 24h'; END IF;
 UPDATE public.whatsapp_conversations SET last_inbound_at=captured+interval '1 second' WHERE phone=phone_fixture;
 IF (SELECT count(*) FROM public.whatsapp_service_returns WHERE phone=phone_fixture)<>n THEN RAISE EXCEPTION 'repeated closed messages must deduplicate'; END IF;
 UPDATE public.whatsapp_conversations SET last_message='unrelated update' WHERE phone=phone_fixture;
 IF (SELECT count(*) FROM public.whatsapp_service_returns WHERE phone=phone_fixture)<>n THEN RAISE EXCEPTION 'non-inbound activity cannot capture'; END IF;
 IF public.wa_prepare_service_returns()<>0 THEN RAISE EXCEPTION 'stock closure must not prepare sends'; END IF;
 IF EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE phone=phone_fixture) THEN RAISE EXCEPTION 'capture must not send immediately'; END IF;
 UPDATE public.whatsapp_settings SET auto_reply_enabled=false WHERE id=1;
 UPDATE public.whatsapp_conversations SET last_inbound_at=captured+interval '2 seconds' WHERE phone=phone_fixture;
 IF EXISTS(SELECT 1 FROM public.whatsapp_service_returns WHERE phone=phone_fixture AND inbound_at=captured+interval '2 seconds') THEN RAISE EXCEPTION 'robot off cannot capture'; END IF;
 IF public.wa_prepare_service_returns()<>0 THEN RAISE EXCEPTION 'robot off cannot prepare sends'; END IF;
 IF has_table_privilege('authenticated','public.whatsapp_service_returns','SELECT') OR has_function_privilege('authenticated','public.wa_prepare_service_returns()','EXECUTE') THEN RAISE EXCEPTION 'private queue must not be callable by visitors'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_class WHERE oid='public.whatsapp_service_returns'::regclass AND relrowsecurity) THEN RAISE EXCEPTION 'RLS required'; END IF;
END $$;
-- A synthetic due timestamp lets the private queue be exercised at any test-run hour.
-- Capture's real next-shift timestamps are checked separately above; every fixture is rolled back.
DO $$
DECLARE f text='5599990000171'; rid uuid; jid uuid; inbound timestamptz=now()-interval '2 minutes';
BEGIN
 IF EXISTS(SELECT 1 FROM public.whatsapp_conversations WHERE phone=f) THEN RAISE EXCEPTION 'queue fixture exists'; END IF;
 UPDATE public.whatsapp_settings SET auto_reply_enabled=false WHERE id=1;
 INSERT INTO public.whatsapp_conversations(phone,last_inbound_at) VALUES(f,inbound);
 INSERT INTO public.whatsapp_service_returns(phone,inbound_at,target_shift) VALUES(f,inbound,now()-interval '1 minute') RETURNING id INTO rid;
 UPDATE public.whatsapp_settings SET auto_reply_enabled=true,account_state='ok',business=jsonb_set(jsonb_set(business,'{stockExhausted}','false'),'{circuitPaused}','false') WHERE id=1;
 IF NOT public.wa_service_return_allowed(rid) THEN RAISE EXCEPTION 'unanswered recent fixture must qualify'; END IF;
 UPDATE public.whatsapp_conversations SET automation_paused=true WHERE phone=f;
 IF public.wa_service_return_allowed(rid) THEN RAISE EXCEPTION 'human pause must block'; END IF;
 UPDATE public.whatsapp_conversations SET automation_paused=false WHERE phone=f;
 IF public.wa_prepare_service_returns()<>1 THEN RAISE EXCEPTION 'exactly one fixture must queue'; END IF;
 SELECT job_id INTO jid FROM public.whatsapp_service_returns WHERE id=rid AND state='queued';
 IF jid IS NULL OR NOT EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE id=jid AND state='pending' AND dedup_key='service-return:'||rid::text AND kind='text' AND payload->>'automatic'='true') THEN RAISE EXCEPTION 'durable automatic job required'; END IF;
 IF public.wa_prepare_service_returns()<>0 THEN RAISE EXCEPTION 'repeated preparation must not duplicate'; END IF;
 IF (SELECT count(*) FROM public.whatsapp_jobs WHERE phone=f)<>1 THEN RAISE EXCEPTION 'single reserved job required'; END IF;
 INSERT INTO public.whatsapp_messages(phone,direction,source,body,status,wa_message_id) VALUES(f,'out','pdv','Resposta de atendimento fictício','accepted','test-service-return-human');
 IF public.wa_service_return_allowed(rid) THEN RAISE EXCEPTION 'human response must cancel return'; END IF;
 UPDATE public.whatsapp_conversations SET automation_paused=false,automation_pause_reason=NULL,last_inbound_at=now() WHERE phone=f;
 IF public.wa_service_return_allowed(rid) THEN RAISE EXCEPTION 'new customer activity must cancel queued return'; END IF;
END $$;
ROLLBACK;