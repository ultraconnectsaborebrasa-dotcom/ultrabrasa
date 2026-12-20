CREATE OR REPLACE FUNCTION public.release_delivery_assignment(p_delivery_id uuid, p_expected_courier_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d public.delivery_orders; old_courier uuid; snapshot jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 SELECT * INTO d FROM public.delivery_orders WHERE id=p_delivery_id FOR UPDATE;
 IF d.id IS NULL OR d.status NOT IN ('Aguardando preparo','Pronto para entrega','Em rota') THEN RAISE EXCEPTION 'Entrega encerrada ou inexistente'; END IF;
 SELECT coalesce(r.courier_id,d.assigned_courier_id) INTO old_courier FROM (SELECT 1) seed LEFT JOIN public.delivery_routes r ON r.id=d.route_id;
 IF old_courier IS NULL OR p_expected_courier_id IS NULL OR old_courier IS DISTINCT FROM p_expected_courier_id THEN RAISE EXCEPTION 'A designação mudou. Atualize as entregas e tente novamente'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 UPDATE public.delivery_orders SET
 courier_settlement_links=coalesce((SELECT jsonb_object_agg(ord::text,jsonb_build_object('shift_id',d.courier_shift_id,'courier_id',coalesce(nullif(p->>'courierId','')::uuid,old_courier),'category',public.courier_receipt_category(p,(o->>'paidAt')::bigint,d.departed_at,NULL))) FROM jsonb_array_elements(coalesce(snapshot->'orders','[]')) o CROSS JOIN LATERAL jsonb_array_elements(coalesce(o->'payments','[]')) WITH ORDINALITY AS payment(p,ord) WHERE o->>'id'=d.order_id),'{}'::jsonb)||d.courier_settlement_links,
 route_id=NULL,assigned_courier_id=NULL,position=0,status=CASE WHEN d.status='Em rota' THEN 'Pronto para entrega' ELSE d.status END,departed_at=NULL,arrived_at=NULL,
 receipt_answer=NULL,receipt_answered_at=NULL,receipt_answered_by=NULL
 WHERE id=d.id;
 INSERT INTO public.delivery_operational_events(delivery_id,courier_id,event,from_courier_id,actor_id,details) VALUES(d.id,old_courier,'assignment_released',old_courier,auth.uid(),jsonb_build_object('previous_route_id',d.route_id,'previous_status',d.status,'reason','Retirada para nova designação'));
 -- The sale leaves the "out for delivery" stage with the courier, so Caixa lists it again; payments are untouched.
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(snapshot->'orders','[]')) o WHERE o->>'id'=d.order_id AND o->>'status'='entrega') THEN
  UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=d.order_id THEN value||jsonb_build_object('status','pronto') ELSE value END) FROM jsonb_array_elements(snapshot->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
 END IF;
END $function$;