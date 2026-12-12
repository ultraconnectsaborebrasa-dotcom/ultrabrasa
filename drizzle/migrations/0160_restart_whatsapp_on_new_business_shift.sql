CREATE OR REPLACE FUNCTION public.wa_can_restart_shift(_confirmed timestamptz,_inbound timestamptz,_paused boolean,_reason text,_assigned uuid,_active boolean) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(_paused AND _reason='order_confirmed' AND _assigned IS NULL AND NOT _active AND _confirmed IS NOT NULL AND _inbound > _confirmed AND _confirmed < ((date_trunc('day',_inbound AT TIME ZONE 'America/Sao_Paulo') + CASE WHEN (_inbound AT TIME ZONE 'America/Sao_Paulo')::time >= time '16:00' THEN interval '16 hours' WHEN (_inbound AT TIME ZONE 'America/Sao_Paulo')::time >= time '08:00' THEN interval '8 hours' ELSE interval '-8 hours' END) AT TIME ZONE 'America/Sao_Paulo'),false)
$$;
REVOKE ALL ON FUNCTION public.wa_can_restart_shift(timestamptz,timestamptz,boolean,text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_can_restart_shift(timestamptz,timestamptz,boolean,text,uuid,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.wa_restart_completed_shift() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE active_order boolean;
BEGIN
 IF NEW.last_inbound_at IS NOT DISTINCT FROM OLD.last_inbound_at OR NEW.last_inbound_at <= OLD.last_inbound_at OR OLD.automation_pause_reason IS DISTINCT FROM 'order_confirmed' OR NOT OLD.automation_paused OR OLD.assigned_to IS NOT NULL THEN RETURN NEW; END IF;
 IF NOT public.wa_can_restart_shift(OLD.order_confirmed_at,NEW.last_inbound_at,OLD.automation_paused,OLD.automation_pause_reason,OLD.assigned_to,false) THEN RETURN NEW; END IF;
 SELECT EXISTS(SELECT 1 FROM public.whatsapp_order_requests r WHERE r.phone=OLD.phone AND (r.status='awaiting_acceptance' OR (r.status='accepted' AND EXISTS(SELECT 1 FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'id'=r.order_id AND coalesce(o->>'status','') NOT IN ('entregue','retirado','cancelado'))))) INTO active_order;
 IF active_order THEN RETURN NEW; END IF;
 NEW.automation_paused:=false; NEW.automation_pause_reason:=NULL; NEW.order_confirmed_at:=NULL;
 NEW.attendance_started_at:=NEW.last_inbound_at; NEW.attendance_status:='new'; NEW.awaiting_since:=now();
 NEW.draft:='{}'::jsonb; NEW.draft_version:=OLD.draft_version+1;
 UPDATE public.whatsapp_jobs SET state='cancelled',lease_until=NULL,completed_at=now() WHERE phone=OLD.phone AND state IN ('pending','leased') AND payload->>'automatic'='true' AND created_at < NEW.last_inbound_at;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wa_restart_completed_shift() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_restart_completed_shift() TO service_role;
CREATE TRIGGER wa_restart_completed_shift BEFORE UPDATE OF last_inbound_at ON public.whatsapp_conversations FOR EACH ROW EXECUTE FUNCTION public.wa_restart_completed_shift();