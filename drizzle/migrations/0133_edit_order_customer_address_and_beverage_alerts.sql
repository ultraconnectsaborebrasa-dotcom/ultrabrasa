CREATE OR REPLACE FUNCTION public.update_pdv_open_order_details(order_id text,input_items jsonb,order_note text,details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE result jsonb; snapshot jsonb; target jsonb; patched jsonb; input_delivery jsonb; phone text;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente o administrador ou o caixa pode editar a comanda'; END IF;
 IF jsonb_typeof(details) IS DISTINCT FROM 'object' OR length(coalesce(details->>'customer',''))>120 THEN RAISE EXCEPTION 'Dados do cliente inválidos'; END IF;
 phone=regexp_replace(coalesce(details->>'customerPhone',''),'[^0-9]','','g');
 IF phone<>'' AND length(phone) NOT IN (10,11,12,13) THEN RAISE EXCEPTION 'WhatsApp inválido'; END IF;
 result=public.update_pdv_open_order(order_id,input_items,order_note);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=update_pdv_open_order_details.order_id;
 patched=target||jsonb_build_object('customer',trim(coalesce(details->>'customer','')),'customerPhone',phone);
 IF target->>'type'='Delivery' THEN
  input_delivery=details->'delivery';
  PERFORM public.validate_delivery_input(input_delivery);
  patched=patched||jsonb_build_object('delivery',input_delivery);
 END IF;
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=update_pdv_open_order_details.order_id THEN patched ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 UPDATE public.delivery_orders SET customer=patched->>'customer',phone=phone WHERE delivery_orders.order_id=update_pdv_open_order_details.order_id;
 RETURN result||jsonb_build_object('customer',patched->>'customer','customerPhone',phone,'delivery',patched->'delivery');
END $fn$;
REVOKE ALL ON FUNCTION public.update_pdv_open_order_details(text,jsonb,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_pdv_open_order_details(text,jsonb,text,jsonb) TO authenticated,service_role;
DO $block$
DECLARE definition text;
BEGIN
 definition=pg_get_functiondef('public.read_pdv_cashier()'::regprocedure);
 IF position('''delivery'',o->''delivery''' in definition)=0 THEN
  definition=replace(definition,'''customerPhone'',o->>''customerPhone'',','''customerPhone'',o->>''customerPhone'',''delivery'',o->''delivery'',');
  IF position('''delivery'',o->''delivery''' in definition)=0 THEN RAISE EXCEPTION 'Projection de comanda incompatível'; END IF;
  EXECUTE definition;
 END IF;
END $block$;
ALTER TABLE public.courier_push_jobs ADD COLUMN IF NOT EXISTS notification_data jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE OR REPLACE FUNCTION public.enqueue_courier_beverage_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE o jsonb; prev jsonb; d public.delivery_orders; cid uuid; amount integer; old_amount integer;
BEGIN
 FOR o IN SELECT value FROM jsonb_array_elements(NEW.data->'orders') WHERE value->>'type'='Delivery' AND value->>'status' IN ('aberta','cozinha','pronto','entrega') LOOP
 SELECT value INTO prev FROM jsonb_array_elements(OLD.data->'orders') WHERE value->>'id'=o->>'id';
 IF prev IS NULL OR o->'items' IS NOT DISTINCT FROM prev->'items' THEN CONTINUE; END IF;
 SELECT coalesce(sum((i->>'qty')::integer),0) INTO amount FROM jsonb_array_elements(o->'items') i WHERE lower(i->>'name') ~ 'refrigerante|coca|guaran|pepsi|sprite|fanta|soda';
 SELECT coalesce(sum((i->>'qty')::integer),0) INTO old_amount FROM jsonb_array_elements(prev->'items') i WHERE lower(i->>'name') ~ 'refrigerante|coca|guaran|pepsi|sprite|fanta|soda';
 IF amount<=old_amount THEN CONTINUE; END IF;
 SELECT * INTO d FROM public.delivery_orders WHERE order_id=o->>'id' AND status IN ('Pronto para entrega','Em rota');
 IF d.id IS NULL THEN CONTINUE; END IF;
 SELECT coalesce(r.courier_id,d.assigned_courier_id) INTO cid FROM (SELECT 1) x LEFT JOIN public.delivery_routes r ON r.id=d.route_id;
 IF cid IS NOT NULL THEN
 INSERT INTO public.courier_push_jobs(delivery_id,courier_id,notification_data) VALUES(d.id,cid,jsonb_build_object('updated',true))
 ON CONFLICT(delivery_id,courier_id) DO UPDATE SET id=gen_random_uuid(),state='pending',created_at=now(),leased_at=NULL,error=NULL,notification_data=EXCLUDED.notification_data WHERE courier_push_jobs.state IN ('sent','failed','expired');
 END IF;
 END LOOP;
 RETURN NEW;
END $fn$;
CREATE TRIGGER zz_courier_beverage_update AFTER UPDATE ON public.pdv_state FOR EACH ROW EXECUTE FUNCTION public.enqueue_courier_beverage_update();