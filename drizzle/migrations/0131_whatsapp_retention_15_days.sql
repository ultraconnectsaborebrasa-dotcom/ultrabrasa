CREATE INDEX IF NOT EXISTS whatsapp_jobs_running_phone_idx ON public.whatsapp_jobs (phone) WHERE state='running';
CREATE INDEX IF NOT EXISTS whatsapp_jobs_created_idx ON public.whatsapp_jobs (created_at);
CREATE INDEX IF NOT EXISTS whatsapp_messages_created_idx ON public.whatsapp_messages (created_at);
CREATE INDEX IF NOT EXISTS whatsapp_events_received_idx ON public.whatsapp_webhook_events (received_at);
CREATE INDEX IF NOT EXISTS payment_receipts_message_idx ON public.payment_receipts (message_id);

CREATE OR REPLACE FUNCTION public.wa_prune_history() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cutoff timestamptz := now() - interval '15 days';
BEGIN
  DELETE FROM public.whatsapp_webhook_events WHERE received_at < cutoff AND processed_at IS NOT NULL;
  DELETE FROM public.whatsapp_jobs WHERE created_at < cutoff AND state IN ('completed','cancelled','failed','unknown');
  DELETE FROM public.whatsapp_messages m WHERE m.created_at < cutoff
    AND NOT EXISTS (SELECT 1 FROM public.payment_receipts r WHERE r.message_id = m.id)
    AND NOT EXISTS (SELECT 1 FROM public.whatsapp_messages x WHERE x.reply_to = m.id);
END $$;
REVOKE ALL ON FUNCTION public.wa_prune_history() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_prune_history() TO service_role;

SELECT cron.schedule('ultrabrasa-whatsapp-prune-15d', '30 6 * * *', 'SELECT public.wa_prune_history()');