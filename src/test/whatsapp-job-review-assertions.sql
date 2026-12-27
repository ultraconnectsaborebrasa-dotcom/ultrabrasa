INSERT INTO public.whatsapp_jobs(id,phone,kind,state,processing_error) VALUES
 ('00000000-0000-0000-0000-000000000010','557300000001','text','unknown','Expected boolean, received null pixPrompt'),
 ('00000000-0000-0000-0000-000000000011','557300000002','text','unknown','WhatsApp [503]: no healthy upstream'),
 ('00000000-0000-0000-0000-000000000012','557300000003','text','unknown','Processamento interrompido'),
 ('00000000-0000-0000-0000-000000000013','557300000004','text','pending',NULL),
 ('00000000-0000-0000-0000-000000000014','557300000005','text','failed','Validação interna antes do envio: payload inválido');
INSERT INTO public.whatsapp_messages(id,phone,direction,reply_to,wa_message_id,status) VALUES
 ('00000000-0000-0000-0000-000000000020','557300000003','out','00000000-0000-0000-0000-000000000012','wamid.synthetic','accepted'),
 ('00000000-0000-0000-0000-000000000021','557300000002','out','00000000-0000-0000-0000-000000000011',NULL,'failed');
INSERT INTO public.whatsapp_pending_statuses(wa_message_id,status) VALUES ('wamid.synthetic','read'),('wamid.unmatched','delivered');
-- Authorization and grants.
SET ROLE authenticated;
SELECT set_config('test.wa_staff','no',false);
DO $$ BEGIN
 BEGIN PERFORM public.wa_read_job_reviews(); RAISE EXCEPTION 'read permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.wa_archive_job_review('00000000-0000-0000-0000-000000000010',true); RAISE EXCEPTION 'archive permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.wa_reconcile_job_reviews(); RAISE EXCEPTION 'reconcile permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('test.wa_staff','yes',false);
DO $$ DECLARE r jsonb; BEGIN
 r:=public.wa_read_job_reviews(0,0,false);
 IF r->>'total'<>'4' OR jsonb_array_length(r->'items')<>0 THEN RAISE EXCEPTION 'count-only invalid %',r; END IF;
 r:=public.wa_read_job_reviews(0,10,false);
 IF NOT (r->'items' @> '[{"outcome":"validation"}]'::jsonb AND r->'items' @> '[{"outcome":"gateway","http_status":"503"}]'::jsonb AND r->'items' @> '[{"outcome":"confirmed","message_status":"accepted"}]'::jsonb) THEN RAISE EXCEPTION 'classification invalid %',r; END IF;
 IF jsonb_array_length(public.wa_read_job_reviews(1,2,false)->'items')<>2 THEN RAISE EXCEPTION 'pagination'; END IF;
 IF public.wa_archive_job_review('00000000-0000-0000-0000-000000000013',true) THEN RAISE EXCEPTION 'pending job archived'; END IF;
 IF NOT public.wa_archive_job_review('00000000-0000-0000-0000-000000000010',true) OR NOT public.wa_archive_job_review('00000000-0000-0000-0000-000000000010',true) THEN RAISE EXCEPTION 'archive failed'; END IF;
 IF public.wa_read_job_reviews(0,10,false)->>'total'<>'3' OR public.wa_read_job_reviews(0,10,true)->>'total'<>'1' THEN RAISE EXCEPTION 'archive count invalid'; END IF;
 IF NOT public.wa_archive_job_review('00000000-0000-0000-0000-000000000010',false) THEN RAISE EXCEPTION 'reopen failed'; END IF;
 IF public.wa_reconcile_job_reviews()<>1 OR public.wa_reconcile_job_reviews()<>0 THEN RAISE EXCEPTION 'reconciliation not idempotent'; END IF;
 IF NOT (public.wa_read_job_reviews(0,10,false)->'items' @> '[{"outcome":"confirmed","message_status":"read"}]'::jsonb) THEN RAISE EXCEPTION 'read not reconciled'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.whatsapp_jobs WHERE state='pending')<>1 OR (SELECT count(*) FROM public.whatsapp_jobs WHERE state='unknown')<>3 OR (SELECT count(*) FROM public.whatsapp_jobs)<>5 THEN RAISE EXCEPTION 'queue changed'; END IF;
 IF (SELECT count(*) FROM public.whatsapp_pending_statuses WHERE wa_message_id='wamid.unmatched')<>1 THEN RAISE EXCEPTION 'unmatched status lost'; END IF;
 IF (SELECT count(*) FROM public.whatsapp_messages)<>2 THEN RAISE EXCEPTION 'message created'; END IF;
 IF (SELECT count(*) FROM public.whatsapp_job_reviews)<>0 THEN RAISE EXCEPTION 'review reopen failed'; END IF;
END $$;
