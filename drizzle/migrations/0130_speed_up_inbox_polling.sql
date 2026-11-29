CREATE INDEX IF NOT EXISTS whatsapp_conversations_recent_idx ON public.whatsapp_conversations (last_message_at DESC);
CREATE INDEX IF NOT EXISTS payment_receipts_recent_idx ON public.payment_receipts (received_at DESC);
CREATE INDEX IF NOT EXISTS payment_receipts_unreviewed_recent_idx ON public.payment_receipts (received_at DESC) WHERE reviewed_at IS NULL;
CREATE INDEX IF NOT EXISTS whatsapp_jobs_failed_recent_idx ON public.whatsapp_jobs (created_at DESC) WHERE state IN ('failed','unknown');