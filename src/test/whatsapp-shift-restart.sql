BEGIN;
DO $$
DECLARE p text := 'shift-test-' || gen_random_uuid(); c public.whatsapp_conversations%rowtype;
BEGIN
 IF NOT public.wa_can_restart_shift('2026-12-04T12:32:00-03:00','2026-12-12T15:02:00-03:00',true,'order_confirmed',NULL,false) THEN RAISE EXCEPTION 'previous day must reopen'; END IF;
 IF NOT public.wa_can_restart_shift('2026-12-12T12:32:00-03:00','2026-12-12T16:00:00-03:00',true,'order_confirmed',NULL,false) THEN RAISE EXCEPTION 'night boundary must reopen'; END IF;
 IF public.wa_can_restart_shift('2026-12-12T12:32:00-03:00','2026-12-12T15:02:00-03:00',true,'order_confirmed',NULL,false) THEN RAISE EXCEPTION 'same lunch shift must stay paused'; END IF;
 IF public.wa_can_restart_shift('2026-12-04T12:32:00-03:00','2026-12-12T15:02:00-03:00',true,'human',NULL,false) THEN RAISE EXCEPTION 'human pause must survive'; END IF;
 IF public.wa_can_restart_shift('2026-12-04T12:32:00-03:00','2026-12-12T15:02:00-03:00',true,'order_confirmed',gen_random_uuid(),false) THEN RAISE EXCEPTION 'assigned staff must survive'; END IF;
 IF public.wa_can_restart_shift('2026-12-04T12:32:00-03:00','2026-12-12T15:02:00-03:00',true,'order_confirmed',NULL,true) THEN RAISE EXCEPTION 'active order must survive'; END IF;
 IF public.wa_can_restart_shift('2026-12-12T12:32:00-03:00','2026-12-04T15:02:00-03:00',true,'order_confirmed',NULL,false) THEN RAISE EXCEPTION 'replay must not reopen'; END IF;
 INSERT INTO public.whatsapp_conversations(phone,name,last_inbound_at,last_message_at,automation_paused,automation_pause_reason,order_confirmed_at,attendance_started_at,draft,draft_version) VALUES(p,'Teste expediente','2026-12-04T12:00:00-03:00','2026-12-04T12:00:00-03:00',true,'order_confirmed','2026-12-04T12:32:00-03:00','2026-12-04T12:00:00-03:00','{}',7);
 PERFORM public.wa_touch_inbound(p,'Ei','Teste expediente','2026-12-12T15:02:00-03:00');
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=p;
 IF c.automation_paused OR c.order_confirmed_at IS NOT NULL OR c.attendance_status<>'new' OR c.draft_version<>8 OR c.attendance_started_at<>'2026-12-12T15:02:00-03:00'::timestamptz THEN RAISE EXCEPTION 'inbound must atomically reset attendance'; END IF;
 UPDATE public.whatsapp_conversations SET automation_paused=true,automation_pause_reason='order_confirmed',order_confirmed_at='2026-12-04T12:32:00-03:00' WHERE phone=p;
 INSERT INTO public.whatsapp_order_requests(phone,inbound_id,request,quoted_total,status) VALUES(p,'shift-test-'||p,'{}',1,'awaiting_acceptance');
 PERFORM public.wa_touch_inbound(p,'Oi','Teste expediente','2026-12-12T15:03:00-03:00');
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=p;
 IF NOT c.automation_paused THEN RAISE EXCEPTION 'pending request must block reset'; END IF;
END $$;
ROLLBACK;
