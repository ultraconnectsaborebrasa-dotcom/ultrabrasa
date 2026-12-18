CREATE OR REPLACE FUNCTION public.wa_restart_completed_shift() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE active_order boolean;
BEGIN
 IF NEW.last_inbound_at IS NOT DISTINCT FROM OLD.last_inbound_at OR NEW.last_inbound_at <= OLD.last_inbound_at OR OLD.automation_pause_reason IS DISTINCT FROM 'order_confirmed' OR NOT OLD.automation_paused THEN RETURN NEW; END IF;
 -- O aceite do pedido vincula a conversa a quem aceitou; esse vínculo não é uma pausa humana ('human') e não deve calar o robô em outro expediente.
 IF NOT public.wa_can_restart_shift(OLD.order_confirmed_at,NEW.last_inbound_at,OLD.automation_paused,OLD.automation_pause_reason,NULL,false) THEN RETURN NEW; END IF;
 SELECT EXISTS(SELECT 1 FROM public.whatsapp_order_requests r WHERE r.phone=OLD.phone AND (r.status='awaiting_acceptance' OR (r.status='accepted' AND EXISTS(SELECT 1 FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'id'=r.order_id AND coalesce(o->>'status','') NOT IN ('entregue','retirado','cancelado'))))) INTO active_order;
 IF active_order THEN RETURN NEW; END IF;
 NEW.automation_paused:=false; NEW.automation_pause_reason:=NULL; NEW.order_confirmed_at:=NULL;
 NEW.assigned_to:=NULL; NEW.assigned_name:=NULL;
 NEW.attendance_started_at:=NEW.last_inbound_at; NEW.attendance_status:='new'; NEW.awaiting_since:=now();
 NEW.draft:='{}'::jsonb; NEW.draft_version:=OLD.draft_version+1;
 UPDATE public.whatsapp_jobs SET state='cancelled',lease_until=NULL,completed_at=now() WHERE phone=OLD.phone AND state IN ('pending','leased') AND payload->>'automatic'='true' AND created_at < NEW.last_inbound_at;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.wa_restart_completed_shift() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_restart_completed_shift() TO service_role;