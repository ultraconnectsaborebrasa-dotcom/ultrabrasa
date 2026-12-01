CREATE OR REPLACE FUNCTION public.exchange_courier_deliveries(p_first_delivery uuid,p_second_delivery uuid,p_first_courier uuid,p_second_courier uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a public.delivery_orders; b public.delivery_orders; ca uuid; cb uuid; exchange_id uuid:=gen_random_uuid();
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF p_first_delivery IS NULL OR p_second_delivery IS NULL OR p_first_delivery=p_second_delivery THEN RAISE EXCEPTION 'Escolha duas entregas diferentes'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 PERFORM 1 FROM public.delivery_orders WHERE id IN(p_first_delivery,p_second_delivery) ORDER BY id FOR UPDATE;
 SELECT * INTO a FROM public.delivery_orders WHERE id=p_first_delivery;
 SELECT * INTO b FROM public.delivery_orders WHERE id=p_second_delivery;
 ca=coalesce((SELECT courier_id FROM public.delivery_routes WHERE id=a.route_id),a.assigned_courier_id);
 cb=coalesce((SELECT courier_id FROM public.delivery_routes WHERE id=b.route_id),b.assigned_courier_id);
 IF a.id IS NULL OR b.id IS NULL OR a.status NOT IN('Pronto para entrega','Em rota') OR b.status NOT IN('Pronto para entrega','Em rota') THEN RAISE EXCEPTION 'Uma das entregas não está mais disponível para troca'; END IF;
 IF ca IS NULL OR cb IS NULL OR ca=cb OR ca IS DISTINCT FROM p_first_courier OR cb IS DISTINCT FROM p_second_courier OR a.route_id IS NULL OR b.route_id IS NULL THEN RAISE EXCEPTION 'As designações mudaram. Atualize as entregas e confira novamente'; END IF;
 PERFORM 1 FROM public.delivery_routes WHERE id IN(a.route_id,b.route_id) ORDER BY id FOR UPDATE;
 -- Release only these two reservations within this transaction. No intermediate state is visible.
 UPDATE public.delivery_orders SET route_id=NULL,assigned_courier_id=NULL WHERE id IN(a.id,b.id);
 PERFORM public.assert_courier_marmita_stock(cb,ARRAY[a.id],NULL);
 PERFORM public.assert_courier_marmita_stock(ca,ARRAY[b.id],NULL);
 UPDATE public.delivery_orders SET route_id=b.route_id,assigned_courier_id=cb,position=b.position,arrived_at=NULL WHERE id=a.id;
 UPDATE public.delivery_orders SET route_id=a.route_id,assigned_courier_id=ca,position=a.position,arrived_at=NULL WHERE id=b.id;
 INSERT INTO public.delivery_operational_events(delivery_id,courier_id,event,from_courier_id,to_courier_id,details,actor_id) VALUES
 (a.id,cb,'transfer',ca,cb,jsonb_build_object('exchange_id',exchange_id,'other_delivery_id',b.id,'old_route_id',a.route_id,'new_route_id',b.route_id),auth.uid()),
 (b.id,ca,'transfer',cb,ca,jsonb_build_object('exchange_id',exchange_id,'other_delivery_id',a.id,'old_route_id',b.route_id,'new_route_id',a.route_id),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.exchange_courier_deliveries(uuid,uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.exchange_courier_deliveries(uuid,uuid,uuid,uuid) TO authenticated,service_role;