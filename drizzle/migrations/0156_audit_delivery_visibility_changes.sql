CREATE OR REPLACE FUNCTION public.audit_delivery_visibility_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE old_courier uuid; new_courier uuid;
BEGIN
 IF OLD.status IS NOT DISTINCT FROM NEW.status AND OLD.route_id IS NOT DISTINCT FROM NEW.route_id AND OLD.assigned_courier_id IS NOT DISTINCT FROM NEW.assigned_courier_id THEN RETURN NEW; END IF;
 SELECT coalesce(r.courier_id,OLD.assigned_courier_id) INTO old_courier FROM (SELECT 1) seed LEFT JOIN public.delivery_routes r ON r.id=OLD.route_id;
 SELECT coalesce(r.courier_id,NEW.assigned_courier_id) INTO new_courier FROM (SELECT 1) seed LEFT JOIN public.delivery_routes r ON r.id=NEW.route_id;
 INSERT INTO public.delivery_operational_events(delivery_id,courier_id,event,from_courier_id,to_courier_id,actor_id,details)
 VALUES(NEW.id,coalesce(new_courier,old_courier),'delivery_visibility_changed',old_courier,new_courier,auth.uid(),jsonb_build_object('previous_status',OLD.status,'new_status',NEW.status,'previous_route_id',OLD.route_id,'new_route_id',NEW.route_id,'order_id',NEW.order_id,'actor_roles',coalesce((SELECT jsonb_agg(ur.role::text) FROM public.user_roles ur WHERE ur.user_id=auth.uid()),'[]'::jsonb),'actor_name',(SELECT display_name FROM public.profiles WHERE id=auth.uid()),'origin',CASE WHEN auth.uid() IS NULL THEN 'system' ELSE 'authenticated_user' END));
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.audit_delivery_visibility_change() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER audit_delivery_visibility_change AFTER UPDATE OF status,route_id,assigned_courier_id ON public.delivery_orders FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.route_id IS DISTINCT FROM NEW.route_id OR OLD.assigned_courier_id IS DISTINCT FROM NEW.assigned_courier_id) EXECUTE FUNCTION public.audit_delivery_visibility_change();