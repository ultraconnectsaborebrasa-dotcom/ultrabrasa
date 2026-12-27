-- A review is not a queue action. Never change job state or replay older messages.
CREATE TABLE IF NOT EXISTS public.whatsapp_job_reviews (
  job_id uuid PRIMARY KEY REFERENCES public.whatsapp_jobs(id) ON DELETE CASCADE,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid NOT NULL
);
ALTER TABLE public.whatsapp_job_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.whatsapp_job_reviews FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.whatsapp_job_reviews TO service_role;

CREATE OR REPLACE FUNCTION public.wa_read_job_reviews(_offset integer DEFAULT 0, _limit integer DEFAULT 0, _archived boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE total bigint; items jsonb; page_size integer := greatest(0,least(coalesce(_limit,0),50)); page_offset integer := greatest(0,coalesce(_offset,0));
BEGIN
 IF public.wa_staff() IS NOT TRUE THEN RAISE EXCEPTION 'Sem permissão para o WhatsApp' USING ERRCODE='42501'; END IF;
 SELECT count(*) INTO total FROM public.whatsapp_jobs j
 LEFT JOIN public.whatsapp_job_reviews r ON r.job_id=j.id
 WHERE j.state IN ('failed','unknown') AND (r.job_id IS NOT NULL)=coalesce(_archived,false);
 IF page_size=0 THEN RETURN jsonb_build_object('total',total,'items','[]'::jsonb); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.created_at DESC,q.id DESC),'[]'::jsonb) INTO items
 FROM (
   SELECT j.id,j.phone,j.kind,j.state,j.created_at,j.attempts,r.reviewed_at,
     CASE
       WHEN m.wa_message_id IS NOT NULL AND m.status IN ('accepted','sent','delivered','read','played') THEN 'confirmed'
       WHEN m.wa_message_id IS NOT NULL AND m.status='failed' THEN 'provider_failed'
       WHEN j.processing_error LIKE 'Validação interna antes do envio:%' AND m.id IS NULL THEN 'validation'
       WHEN j.processing_error LIKE '%pixPrompt%' AND j.processing_error LIKE '%Expected boolean, received null%' AND m.id IS NULL THEN 'validation'
       WHEN j.processing_error ~ '^WhatsApp \[5[0-9]{2}\]:' THEN 'gateway'
       WHEN j.processing_error LIKE 'Processamento interrompido%' THEN 'interrupted'
       WHEN m.status='failed' AND j.processing_error ~ '^WhatsApp \[4[0-9]{2}\]:' AND j.processing_error !~ '^WhatsApp \[(408|425|429|499)\]:' THEN 'provider_failed'
       WHEN j.state='failed' THEN 'failed'
       ELSE 'unknown'
     END AS outcome,
     m.status AS message_status,
     -- Do not expose raw connector response bodies (which can contain secrets).
     substring(j.processing_error FROM '^WhatsApp \[([0-9]{3})\]:') AS http_status
   FROM public.whatsapp_jobs j
   LEFT JOIN public.whatsapp_job_reviews r ON r.job_id=j.id
   LEFT JOIN public.whatsapp_messages m ON m.reply_to=j.id::text AND m.phone=j.phone AND m.direction='out'
   WHERE j.state IN ('failed','unknown') AND (r.job_id IS NOT NULL)=coalesce(_archived,false)
   ORDER BY j.created_at DESC,j.id DESC OFFSET page_offset LIMIT page_size
 ) q;
 RETURN jsonb_build_object('total',total,'items',items);
END $$;

CREATE OR REPLACE FUNCTION public.wa_archive_job_review(_id uuid, _archive boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF public.wa_staff() IS NOT TRUE THEN RAISE EXCEPTION 'Sem permissão para o WhatsApp' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.whatsapp_jobs WHERE id=_id AND state IN ('failed','unknown') FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF _archive IS TRUE THEN
   INSERT INTO public.whatsapp_job_reviews(job_id,reviewed_by) VALUES(_id,auth.uid()) ON CONFLICT(job_id) DO NOTHING;
 ELSE
   DELETE FROM public.whatsapp_job_reviews WHERE job_id=_id;
 END IF;
 RETURN true;
END $$;

-- Explicit, bounded recovery of status events with an exact provider ID only.
-- No customer matching by telephone, no calls to Meta, no job updates.
CREATE OR REPLACE FUNCTION public.wa_reconcile_job_reviews()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE mid text; processed integer := 0;
BEGIN
 IF public.wa_staff() IS NOT TRUE THEN RAISE EXCEPTION 'Sem permissão para o WhatsApp' USING ERRCODE='42501'; END IF;
 FOR mid IN SELECT DISTINCT p.wa_message_id
   FROM public.whatsapp_pending_statuses p
   JOIN public.whatsapp_messages m ON m.wa_message_id=p.wa_message_id
   ORDER BY p.wa_message_id LIMIT 100
 LOOP
   PERFORM public.wa_reconcile(mid);
   processed := processed+1;
 END LOOP;
 RETURN processed;
END $$;

REVOKE ALL ON FUNCTION public.wa_read_job_reviews(integer,integer,boolean), public.wa_archive_job_review(uuid,boolean), public.wa_reconcile_job_reviews() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_read_job_reviews(integer,integer,boolean), public.wa_archive_job_review(uuid,boolean), public.wa_reconcile_job_reviews() TO authenticated;
