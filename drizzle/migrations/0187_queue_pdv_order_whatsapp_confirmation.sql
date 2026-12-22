CREATE OR REPLACE FUNCTION public.queue_pdv_order_confirmation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE o jsonb; p text; other text;
BEGIN
 IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
 FOR o IN
   SELECT n.value FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n(value)
   LEFT JOIN jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb)) prev(value) ON prev.value->>'id'=n.value->>'id'
   WHERE n.value->>'status' IN ('cozinha','pronto','pago','retirado')
     AND (prev.value IS NULL OR prev.value->>'status'='aberta')
     AND coalesce(n.value->>'source','') NOT IN ('catalog','whatsapp')
     AND coalesce(n.value->>'id','')<>''
     AND NOT EXISTS(SELECT 1 FROM public.whatsapp_order_requests r WHERE r.order_id=n.value->>'id')
     AND CASE WHEN n.value->>'createdAt' ~ '^[0-9]+([.][0-9]+)?$' THEN (n.value->>'createdAt')::numeric >= extract(epoch from now()-interval '5 minutes')*1000 ELSE false END
 LOOP
   p=public.normalize_phone(o->>'customerPhone');
   IF p IS NULL THEN CONTINUE; END IF;
   other=CASE WHEN p ~ '^55[0-9]{2}9[0-9]{8}$' THEN substr(p,1,4)||substr(p,6) ELSE NULL END;
   SELECT c.phone INTO other FROM public.whatsapp_conversations c WHERE c.phone IN(p,other) ORDER BY c.last_inbound_at DESC NULLS LAST LIMIT 1;
   p=coalesce(other,p);
   INSERT INTO public.whatsapp_conversations(phone,name,automation_paused,automation_pause_reason,order_confirmed_at)
   VALUES(p,coalesce(o->>'customer',''),true,'order_confirmed',now())
   ON CONFLICT(phone) DO UPDATE SET order_confirmed_at=now(),automation_paused=true,
     automation_pause_reason=CASE WHEN whatsapp_conversations.automation_pause_reason='human' THEN 'human' ELSE 'order_confirmed' END;
   INSERT INTO public.whatsapp_jobs(dedup_key,phone,kind,payload)
   VALUES('accepted:pdv:'||(o->>'id'),p,'text',jsonb_build_object('orderId',o->>'id','automatic',false))
   ON CONFLICT(dedup_key) DO NOTHING;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.queue_pdv_order_confirmation() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER queue_pdv_order_confirmation AFTER UPDATE OF data ON public.pdv_state FOR EACH ROW EXECUTE FUNCTION public.queue_pdv_order_confirmation();