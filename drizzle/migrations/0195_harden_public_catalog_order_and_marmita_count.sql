-- Public catalog checkout cannot prove ownership of the submitted phone: it must not
-- pause, reset the draft or change the attendance stage of an existing conversation.
-- A conversation created by this very call still starts silenced, as before.
DO $mig$
DECLARE d text; n text;
BEGIN
 d:=pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 n:=replace(d,
  'INSERT INTO public.whatsapp_conversations(phone,name,last_message,last_message_at) VALUES(v_phone,v_name,''Pedido ''||code||'' pelo catálogo'',now())',
  'INSERT INTO public.whatsapp_conversations(phone,name,last_message,last_message_at,automation_paused,automation_pause_reason,order_confirmed_at) VALUES(v_phone,v_name,''Pedido ''||code||'' pelo catálogo'',now(),true,''order_confirmed'',now())');
 IF n=d THEN RAISE EXCEPTION 'catalog_place_order: conversation insert not found'; END IF;
 d:=n;
 n:=regexp_replace(d,'\s*UPDATE public\.whatsapp_conversations SET automation_paused=true[^;]*WHERE whatsapp_conversations\.phone=v_phone;','');
 IF n=d OR position('draft=''{}''' in n)>0 THEN RAISE EXCEPTION 'catalog_place_order: conversation update not removed'; END IF;
 EXECUTE n;
END $mig$;

-- Internal helper used only by security-definer delivery/stock routines.
REVOKE EXECUTE ON FUNCTION public.delivery_marmita_quantity(text) FROM PUBLIC, anon, authenticated;