CREATE OR REPLACE FUNCTION public.transfer_delivery(delivery_id uuid,new_courier_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE d public.delivery_orders; old_route public.delivery_routes; old_courier uuid; rid uuid; origin text; next_position integer; courier_name text;
BEGIN
 IF NOT public.delivery_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 SELECT * INTO d FROM public.delivery_orders WHERE id=transfer_delivery.delivery_id FOR UPDATE;
 IF d.id IS NULL OR d.status IN ('Entregue','Cancelado') THEN RAISE EXCEPTION 'Entrega encerrada ou inexistente'; END IF;
 SELECT * INTO old_route FROM public.delivery_routes WHERE id=d.route_id FOR UPDATE;
 old_courier=coalesce(old_route.courier_id,d.assigned_courier_id);
 IF old_courier=new_courier_id THEN RAISE EXCEPTION 'Esta entrega já está com o entregador escolhido'; END IF;
 PERFORM public.assert_courier_marmita_stock(new_courier_id,ARRAY[d.id],NULL);
 SELECT name INTO courier_name FROM public.delivery_couriers WHERE id=new_courier_id;
 SELECT r.id INTO rid FROM public.delivery_routes r WHERE r.courier_id=new_courier_id
 AND EXISTS(SELECT 1 FROM public.delivery_orders s WHERE s.route_id=r.id AND s.status NOT IN ('Entregue','Cancelado'))
 ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE;
 IF rid IS NULL THEN
  rid=gen_random_uuid(); origin=coalesce(old_route.origin,(SELECT base_address FROM public.delivery_operation_settings WHERE id=1),'');
  INSERT INTO public.delivery_routes(id,name,courier_id,origin,created_by) VALUES(rid,left('Entregas · '||courier_name,120),new_courier_id,left(origin,500),auth.uid());
 END IF;
 SELECT coalesce(max(position),0)+1 INTO next_position FROM public.delivery_orders WHERE route_id=rid;
 UPDATE public.delivery_orders SET route_id=rid,assigned_courier_id=new_courier_id,position=next_position WHERE id=d.id;
 INSERT INTO public.delivery_operational_events(delivery_id,courier_id,event,from_courier_id,to_courier_id,details,actor_id) VALUES(d.id,new_courier_id,'transfer',old_courier,new_courier_id,jsonb_build_object('old_route_id',d.route_id,'new_route_id',rid),auth.uid());
 RETURN rid;
END $function$;
REVOKE ALL ON FUNCTION public.transfer_delivery(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.transfer_delivery(uuid,uuid) TO authenticated,service_role;