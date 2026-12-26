-- Fila única por entregador: uma sequência persistida entre lotes (route_id), sem mover pedidos de rota.
-- Aditiva e retrocompatível: coluna anulável; rotas, posições internas e reorder_delivery_route permanecem intactos.
ALTER TABLE public.delivery_orders ADD COLUMN IF NOT EXISTS courier_sequence integer;
COMMENT ON COLUMN public.delivery_orders.courier_sequence IS 'Ordem da entrega na fila única do entregador; NULL = ainda não organizada (entra ao final).';

-- Concluir, cancelar, transferir, trocar ou devolver uma entrega descarta a posição antiga.
CREATE FUNCTION public.clear_delivery_courier_sequence() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NEW.courier_sequence IS NOT NULL AND (NEW.route_id IS DISTINCT FROM OLD.route_id
  OR NEW.assigned_courier_id IS DISTINCT FROM OLD.assigned_courier_id OR NEW.status IN ('Entregue','Cancelado')) THEN
  NEW.courier_sequence:=NULL;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_delivery_courier_sequence BEFORE UPDATE OF status,route_id,assigned_courier_id ON public.delivery_orders
FOR EACH ROW EXECUTE FUNCTION public.clear_delivery_courier_sequence();

-- Um lote inteiro que muda de entregador também entra ao final da fila do novo entregador.
CREATE FUNCTION public.clear_route_courier_sequence() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.delivery_orders SET courier_sequence=NULL WHERE route_id=NEW.id AND courier_sequence IS NOT NULL;
 RETURN NEW;
END $$;
CREATE TRIGGER clear_route_courier_sequence AFTER UPDATE OF courier_id ON public.delivery_routes
FOR EACH ROW WHEN (OLD.courier_id IS DISTINCT FROM NEW.courier_id) EXECUTE FUNCTION public.clear_route_courier_sequence();
REVOKE ALL ON FUNCTION public.clear_delivery_courier_sequence() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.clear_route_courier_sequence() FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.reorder_courier_deliveries(p_courier_id uuid,p_expected_order uuid[],p_new_order uuid[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.delivery_couriers; current_order uuid[];
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 -- Same dispatch lock used by QR claim, transfer, arrival and completion.
 PERFORM pg_advisory_xact_lock(742021);
 SELECT * INTO c FROM public.delivery_couriers WHERE id=p_courier_id;
 IF c.id IS NULL OR NOT (public.delivery_staff() OR (
  public.has_role(auth.uid(),'courier') AND c.user_id=auth.uid() AND c.active AND c.deleted_at IS NULL
  AND public.courier_has_open_shift(c.id))) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM 1 FROM public.delivery_orders d JOIN public.delivery_routes r ON r.id=d.route_id
 WHERE r.courier_id=c.id AND d.status NOT IN ('Entregue','Cancelado') ORDER BY d.id FOR UPDATE OF d;
 -- Canonical queue: saved sequence first; newly assigned stops follow by batch age and internal position.
 SELECT coalesce(array_agg(d.id ORDER BY d.courier_sequence NULLS LAST,r.created_at,d.position,d.id),'{}'::uuid[]) INTO current_order
 FROM public.delivery_orders d JOIN public.delivery_routes r ON r.id=d.route_id
 WHERE r.courier_id=c.id AND d.status NOT IN ('Entregue','Cancelado');
 IF cardinality(current_order)<2 OR current_order IS DISTINCT FROM p_expected_order THEN
  RAISE EXCEPTION 'As entregas mudaram. Confira a lista atualizada e tente novamente.';
 END IF;
 IF p_new_order IS NULL OR cardinality(p_new_order)<>cardinality(current_order)
  OR (SELECT array_agg(x ORDER BY x) FROM unnest(p_new_order) x) IS DISTINCT FROM
     (SELECT array_agg(x ORDER BY x) FROM unnest(current_order) x) THEN
  RAISE EXCEPTION 'A nova ordem precisa conter exatamente as entregas pendentes do entregador.';
 END IF;
 IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=ANY(current_order) AND arrived_at IS NOT NULL) THEN
  RAISE EXCEPTION 'Finalize a entrega com chegada confirmada antes de reorganizar.';
 END IF;
 IF p_new_order=current_order THEN RETURN; END IF;
 UPDATE public.delivery_orders d SET courier_sequence=s.ordinality::integer
 FROM unnest(p_new_order) WITH ORDINALITY s(id,ordinality)
 WHERE d.id=s.id AND d.id=ANY(current_order) AND d.courier_sequence IS DISTINCT FROM s.ordinality::integer;
 -- Calculated distance/duration from an earlier sequence are no longer valid.
 UPDATE public.delivery_routes SET distance_meters=NULL,duration_seconds=NULL
 WHERE id IN (SELECT route_id FROM public.delivery_orders WHERE id=ANY(current_order))
 AND (distance_meters IS NOT NULL OR duration_seconds IS NOT NULL);
 INSERT INTO public.delivery_operational_events(delivery_id,courier_id,event,details,actor_id)
 VALUES(current_order[1],c.id,'courier_reorder',jsonb_build_object('before',current_order,'after',p_new_order),auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.reorder_courier_deliveries(uuid,uuid[],uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.reorder_courier_deliveries(uuid,uuid[],uuid[]) TO authenticated,service_role;
