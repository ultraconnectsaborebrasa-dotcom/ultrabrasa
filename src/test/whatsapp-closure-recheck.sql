\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE TABLE public.whatsapp_settings (
 id integer PRIMARY KEY, business jsonb NOT NULL DEFAULT '{}',
 auto_reply_enabled boolean NOT NULL DEFAULT true, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.whatsapp_jobs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, dedup_key text UNIQUE, kind text,
 payload jsonb, state text NOT NULL DEFAULT 'pending', created_at timestamptz NOT NULL DEFAULT now(),
 processing_error text, completed_at timestamptz
);
CREATE FUNCTION public.wa_staff() RETURNS boolean LANGUAGE sql AS $$SELECT true$$;
INSERT INTO public.whatsapp_settings(id) VALUES (1);
\ir ../../drizzle/migrations/0082_whatsapp_stock_exhausted_mode.sql
\ir ../../drizzle/migrations/0168_temporary_whatsapp_stock_closure.sql
\ir ../../drizzle/migrations/0222_whatsapp_closure_reply_recheck.sql
INSERT INTO public.whatsapp_jobs(dedup_key,kind,payload) VALUES
 ('delivery-time:in1','text','{"automatic":true,"inboundId":"in1"}'),
 ('delivery-time-menu:in1','text','{"automatic":true,"inboundId":"in1"}'),
 ('store-location:in2','text','{"automatic":true,"inboundId":"in2"}'),
 ('stock-exhausted:period:phone','text','{"automatic":true,"inboundId":"in2"}'),
 ('first-contact-reminder:in1','text','{"automatic":true,"inboundId":"in1"}'),
 ('interpret:in1','interpret','{"automatic":true,"inboundId":"in1"}'),
 ('receipt:in1','receipt','{"automatic":true,"inboundId":"in1"}'),
 ('accepted:order','text','{"automatic":false}'),
 ('reply:stale','text','{"automatic":true,"inboundId":"old"}'),
 ('reply:ambiguous','text','{"automatic":true,"inboundId":"old2"}');
UPDATE public.whatsapp_jobs SET created_at=now()-interval '1 hour' WHERE dedup_key='reply:stale';
UPDATE public.whatsapp_jobs SET state='unknown' WHERE dedup_key='reply:ambiguous';
SELECT public.set_whatsapp_stock_exhausted_three_hours();
DO $$ BEGIN
 IF (SELECT count(*) FROM public.whatsapp_jobs WHERE dedup_key LIKE 'delivery-time%' AND state='pending' AND payload->>'closureInterrupted'='true')<>2 THEN RAISE EXCEPTION 'Fresh replies lost'; END IF;
 IF EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE dedup_key IN ('store-location:in2','stock-exhausted:period:phone','interpret:in1','receipt:in1','accepted:order') AND state<>'pending') THEN RAISE EXCEPTION 'Protected jobs changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE dedup_key IN ('first-contact-reminder:in1','reply:stale') AND state<>'cancelled') THEN RAISE EXCEPTION 'Obsolete jobs survived'; END IF;
 IF (SELECT state FROM public.whatsapp_jobs WHERE dedup_key='reply:ambiguous')<>'unknown' THEN RAISE EXCEPTION 'Ambiguous send changed'; END IF;
 IF (SELECT stock_exhausted_until FROM public.whatsapp_settings WHERE id=1) IS NULL THEN RAISE EXCEPTION 'Lost temporary expiry'; END IF;
END $$;
SELECT public.set_whatsapp_stock_exhausted(false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.whatsapp_jobs WHERE dedup_key LIKE 'delivery-time%' AND state='pending' AND payload->>'closureInterrupted'='true')<>2 THEN RAISE EXCEPTION 'Reopening lost interruption marker'; END IF;
 IF (SELECT stock_exhausted_until FROM public.whatsapp_settings WHERE id=1) IS NOT NULL THEN RAISE EXCEPTION 'Expiry not cleared'; END IF;
END $$;
