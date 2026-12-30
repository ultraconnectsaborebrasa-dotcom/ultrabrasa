-- Isolated PostgreSQL only; no real contacts or provider calls.
BEGIN;
CREATE TABLE public.whatsapp_settings(id integer PRIMARY KEY,business jsonb,auto_reply_enabled boolean);
INSERT INTO public.whatsapp_settings VALUES (1,'{"advanceFrom":"10:00","departureFrom":"11:00","stockExhausted":true,"hours":[{"day":6,"lunchEnd":""}]}',true);
CREATE TABLE public.whatsapp_service_returns(phone text,inbound_at timestamptz,target_shift timestamptz,state text DEFAULT 'pending',PRIMARY KEY(phone,target_shift));
-- Minimal catalog fixture with the same guard as the actual existing RPC.
CREATE FUNCTION public.catalog_place_order(_client_key uuid,_order jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER AS $body$
DECLARE p jsonb := _order;
BEGIN
  IF lower(btrim(p->>'category'))='marmitas' AND ((now() AT TIME ZONE 'America/Bahia')::time >= time '15:30' OR (now() AT TIME ZONE 'America/Bahia')::time < time '08:00') THEN RAISE EXCEPTION 'Marmitas disponíveis das 08:00 às 15:30'; END IF;
  RETURN p;
END $body$;
CREATE OR REPLACE FUNCTION public.wa_can_restart_shift(_confirmed timestamp with time zone, _inbound timestamp with time zone, _paused boolean, _reason text, _assigned uuid, _active boolean)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT coalesce(_paused AND _reason='order_confirmed' AND _assigned IS NULL AND NOT _active AND _confirmed IS NOT NULL AND _inbound > _confirmed AND _confirmed < ((date_trunc('day',_inbound AT TIME ZONE 'America/Sao_Paulo') + CASE WHEN (_inbound AT TIME ZONE 'America/Sao_Paulo')::time >= time '16:00' THEN interval '16 hours' WHEN (_inbound AT TIME ZONE 'America/Sao_Paulo')::time >= time '08:00' THEN interval '8 hours' ELSE interval '-8 hours' END) AT TIME ZONE 'America/Sao_Paulo'),false)
$function$
;
CREATE OR REPLACE FUNCTION public.wa_next_service_shift(_at timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
 SELECT (
   date_trunc('day', _at AT TIME ZONE 'America/Sao_Paulo') +
   CASE
     WHEN (_at AT TIME ZONE 'America/Sao_Paulo')::time < time '09:00' THEN interval '9 hours'
     WHEN (_at AT TIME ZONE 'America/Sao_Paulo')::time < time '18:00' THEN interval '18 hours'
     ELSE interval '1 day 9 hours'
   END
 ) AT TIME ZONE 'America/Sao_Paulo';
$function$
;
CREATE OR REPLACE FUNCTION public.wa_capture_service_return()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 s public.whatsapp_settings;
 t time;
 first_shift timestamptz;
 second_shift timestamptz;
BEGIN
 IF NEW.last_inbound_at IS NULL THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' THEN
   IF NEW.last_inbound_at IS NOT DISTINCT FROM OLD.last_inbound_at THEN RETURN NEW; END IF;
 END IF;
 IF NEW.last_inbound_at < now() - interval '24 hours'
    OR NEW.last_inbound_at > now() + interval '1 minute'
    OR NEW.assigned_to IS NOT NULL
    OR NEW.automation_paused THEN
   RETURN NEW;
 END IF;
 SELECT * INTO s FROM public.whatsapp_settings WHERE id = 1;
 IF NOT coalesce(s.auto_reply_enabled, false) THEN RETURN NEW; END IF;
 t := (NEW.last_inbound_at AT TIME ZONE 'America/Sao_Paulo')::time;
 IF NOT coalesce((s.business->>'stockExhausted')::boolean, false) AND ((t >= time '08:00' AND t < time '15:30') OR (t >= time '16:00' AND t < time '23:30')) THEN
   RETURN NEW;
 END IF;

 first_shift := public.wa_next_service_shift(NEW.last_inbound_at);
 INSERT INTO public.whatsapp_service_returns(phone, inbound_at, target_shift)
 VALUES (NEW.phone, NEW.last_inbound_at, first_shift)
 ON CONFLICT (phone, target_shift) DO UPDATE
   SET inbound_at = greatest(whatsapp_service_returns.inbound_at, EXCLUDED.inbound_at)
   WHERE whatsapp_service_returns.state = 'pending';

 second_shift := public.wa_next_service_shift(first_shift);
 IF second_shift < NEW.last_inbound_at + interval '24 hours' THEN
   INSERT INTO public.whatsapp_service_returns(phone, inbound_at, target_shift)
   VALUES (NEW.phone, NEW.last_inbound_at, second_shift)
   ON CONFLICT (phone, target_shift) DO UPDATE
     SET inbound_at = greatest(whatsapp_service_returns.inbound_at, EXCLUDED.inbound_at)
     WHERE whatsapp_service_returns.state = 'pending';
 END IF;

 RETURN NEW;
END $function$
;

\ir ../../drizzle/migrations/0239_marmita_opening_06.sql
DO $check$
BEGIN
 IF (SELECT business FROM public.whatsapp_settings WHERE id=1) IS DISTINCT FROM '{"advanceFrom":"06:00","departureFrom":"11:00","stockExhausted":true,"hours":[{"day":6,"lunchEnd":""}]}'::jsonb THEN RAISE EXCEPTION 'Settings outside advanceFrom changed'; END IF;
 IF NOT public.wa_can_restart_shift('2026-12-28 20:00-03','2026-12-29 06:00-03',true,'order_confirmed',NULL,false) THEN RAISE EXCEPTION 'Must restart at 06:00'; END IF;
 IF public.wa_can_restart_shift('2026-12-28 20:00-03','2026-12-29 05:59-03',true,'order_confirmed',NULL,false) THEN RAISE EXCEPTION 'Must not restart at 05:59'; END IF;
 IF public.wa_can_restart_shift('2026-12-28 20:00-03','2026-12-29 06:00-03',true,'order_confirmed',NULL,true) THEN RAISE EXCEPTION 'Active order must block restart'; END IF;
 IF public.wa_next_service_shift('2026-12-29 05:59-03') IS DISTINCT FROM timestamptz '2026-12-29 09:00-03' THEN RAISE EXCEPTION 'Proactive return schedule changed'; END IF;
 IF position('t >= time ''06:00'' AND t < time ''15:30''' IN pg_get_functiondef('public.wa_capture_service_return()'::regprocedure))=0 THEN RAISE EXCEPTION 'Capture boundary not updated'; END IF;
 IF position('::time < time ''06:00''' IN pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure))=0 THEN RAISE EXCEPTION 'Catalog bound not updated'; END IF;
 IF (SELECT count(*) FROM public.whatsapp_service_returns)<>0 THEN RAISE EXCEPTION 'Migration must not queue any returns'; END IF;
END $check$;
ROLLBACK;
