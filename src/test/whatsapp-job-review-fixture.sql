-- Isolated test database only; synthetic data and no outbound workers.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE FUNCTION public.wa_staff() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT current_setting('test.wa_staff',true)='yes' $$;
CREATE TABLE public.whatsapp_jobs (
 id uuid PRIMARY KEY, phone text NOT NULL, kind text NOT NULL, state text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 1,
 processing_error text, provider_id text
);
CREATE TABLE public.whatsapp_messages (
 id uuid PRIMARY KEY, phone text NOT NULL, direction text NOT NULL, reply_to text UNIQUE,
 wa_message_id text UNIQUE, status text, error text,
 sent_at timestamptz, delivered_at timestamptz, read_at timestamptz, failed_at timestamptz
);
CREATE TABLE public.whatsapp_pending_statuses (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), wa_message_id text NOT NULL,
 status text NOT NULL, provider_at timestamptz NOT NULL DEFAULT now(), errors jsonb,
 UNIQUE(wa_message_id,status)
);
-- Run the existing real wa_apply_status/wa_reconcile functions from migration 0026 separately.
