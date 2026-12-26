-- One canonical sequence, shared by the delivery board and courier app.
CREATE FUNCTION public.reorder_delivery_route(p_route_id uuid,p_expected_order uuid[],p_new_order uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE r public.delivery_routes; current_order uuid[]; closed_position integer;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 -- Same dispatch lock used by QR claim, transfer, arrival and completion.
 PERFORM pg_advisory_xact_lock(742021);
 SELECT * INTO r FROM public.delivery_routes WHERE id=p_route_id FOR UPDATE;
 IF r.id IS NULL OR NOT (public.delivery_staff() OR (
  public.has_role(auth.uid(),'courier') AND EXISTS(
   SELECT 1 FROM public.delivery_couriers c WHERE c.id=r.courier_id AND c.user_id=auth.uid()
   AND c.active AND c.deleted_at IS NULL AND public.courier_has_open_shift(c.id)
  ))) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM 1 FROM public.delivery_orders WHERE route_id=r.id ORDER BY id FOR UPDATE;
 SELECT coalesce(array_agg(id ORDER BY position,id),'{}'::uuid[]) INTO current_order
 FROM public.delivery_orders WHERE route_id=r.id AND status NOT IN ('Entregue','Cancelado');
 IF cardinality(current_order)<2 OR current_order IS DISTINCT FROM p_expected_order THEN
  RAISE EXCEPTION 'A rota mudou. Confira a lista atualizada e tente novamente.';
 END IF;
 IF p_new_order IS NULL OR cardinality(p_new_order)<>cardinality(current_order)
  OR (SELECT array_agg(x ORDER BY x) FROM unnest(p_new_order) x) IS DISTINCT FROM
     (SELECT array_agg(x ORDER BY x) FROM unnest(current_order) x) THEN
  RAISE EXCEPTION 'A nova ordem precisa conter exatamente as entregas pendentes da rota.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE route_id=r.id AND status NOT IN ('Entregue','Cancelado') AND arrived_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Finalize a entrega com chegada confirmada antes de reorganizar.';
 END IF;
 IF p_new_order=current_order THEN RETURN; END IF;
 SELECT coalesce(max(position),0) INTO closed_position FROM public.delivery_orders
 WHERE route_id=r.id AND status IN ('Entregue','Cancelado');
 UPDATE public.delivery_orders d SET position=(closed_position+s.ordinality)::integer
 FROM unnest(p_new_order) WITH ORDINALITY s(id,ordinality)
 WHERE d.id=s.id AND d.route_id=r.id AND d.status NOT IN ('Entregue','Cancelado')
 AND d.position IS DISTINCT FROM (closed_position+s.ordinality)::integer;
 -- Calculated distance/duration from an earlier sequence are no longer valid.
 UPDATE public.delivery_routes SET distance_meters=NULL,duration_seconds=NULL
 WHERE id=r.id AND (distance_meters IS NOT NULL OR duration_seconds IS NOT NULL);
 INSERT INTO public.delivery_operational_events(delivery_id,courier_id,event,details,actor_id)
 VALUES(current_order[1],r.courier_id,'route_reorder',jsonb_build_object('route_id',r.id,'before',current_order,'after',p_new_order),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.reorder_delivery_route(uuid,uuid[],uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reorder_delivery_route(uuid,uuid[],uuid[]) TO authenticated,service_role;
