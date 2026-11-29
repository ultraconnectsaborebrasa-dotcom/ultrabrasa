CREATE OR REPLACE FUNCTION public.wa_prune_history() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE cutoff timestamptz := now() - interval '15 days';
BEGIN
  DELETE FROM public.whatsapp_webhook_events WHERE received_at < cutoff AND processed_at IS NOT NULL;
  DELETE FROM public.whatsapp_jobs WHERE created_at < cutoff AND state IN ('completed','cancelled','failed','unknown');
  DELETE FROM public.whatsapp_messages m WHERE m.created_at < cutoff
    AND NOT EXISTS (SELECT 1 FROM public.payment_receipts r WHERE r.message_id = m.id)
    AND NOT EXISTS (SELECT 1 FROM public.whatsapp_messages x WHERE x.reply_to IN (m.id::text, m.wa_message_id));
END $$;
REVOKE ALL ON FUNCTION public.wa_prune_history() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_prune_history() TO service_role;