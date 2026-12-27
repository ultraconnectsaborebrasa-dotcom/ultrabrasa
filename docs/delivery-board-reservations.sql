-- Pending approval: read-only replacement of existing delivery board RPC.
-- Install through a managed migration; this file is not automatically applied.
BEGIN;
CREATE OR REPLACE FUNCTION public.read_delivery_board_scoped(p_active_only boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; is_admin boolean; result jsonb; board jsonb;
BEGIN
 is_admin=public.has_role(auth.uid(),'admin');
 IF NOT public.delivery_staff() AND NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 WITH orders AS MATERIALIZED (SELECT value AS o, value->>'id' AS order_id FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)))
 SELECT coalesce(jsonb_agg((CASE WHEN is_admin OR d.status NOT IN ('Entregue','Cancelado') THEN to_jsonb(d) ELSE to_jsonb(d)-'cash_for'-'payment_method' END)||jsonb_build_object('number',o->'number','note',coalesce(o->>'note',''),'kitchen',o->'kitchen','items',(SELECT coalesce(jsonb_agg(jsonb_build_object('productId',i->>'productId','name',i->>'name','qty',i->'qty','note',i->>'note')),'[]') FROM jsonb_array_elements(coalesce(o->'items','[]')) i),'courier_id',coalesce(r.courier_id,d.assigned_courier_id),'order_status',o->>'status','payment_status',CASE WHEN EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(o->'payments','[]')) p WHERE p->>'verification'='unverified') THEN 'Pago — conferir comprovante' WHEN jsonb_array_length(coalesce(o->'payments','[]'))>0 THEN 'Pago' ELSE 'Pendente' END,'total',CASE WHEN is_admin OR d.status NOT IN ('Entregue','Cancelado') THEN t.total END,'due',CASE WHEN is_admin OR d.status NOT IN ('Entregue','Cancelado') THEN greatest(0,t.total-coalesce((SELECT sum((p->>'amount')::numeric) FROM jsonb_array_elements(coalesce(o->'payments','[]')) p),0)) END,'change',CASE WHEN is_admin OR d.status NOT IN ('Entregue','Cancelado') THEN greatest(0,d.cash_for-t.total) END) ORDER BY d.created_at DESC),'[]') INTO result
 FROM public.delivery_orders d LEFT JOIN public.delivery_routes r ON r.id=d.route_id LEFT JOIN orders ON orders.order_id=d.order_id
 LEFT JOIN LATERAL(SELECT greatest(0,coalesce((SELECT sum((i->>'qty')::numeric*(i->>'price')::numeric) FROM jsonb_array_elements(coalesce(o->'items','[]')) i),0)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0)) total) t ON true
 WHERE (is_admin OR public.delivery_staff() OR (public.has_role(auth.uid(),'courier') AND EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.id=r.courier_id AND c.user_id=auth.uid() AND c.active)))
 AND (NOT coalesce(p_active_only,false) OR d.status NOT IN ('Entregue','Cancelado')
 OR d.created_at >= date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
 OR EXISTS(SELECT 1 FROM public.delivery_orders active WHERE active.route_id=d.route_id AND active.status NOT IN ('Entregue','Cancelado')));
 -- Calculate reservations for the same authorized courier set as before.
 -- Materialize the relevant orders before expanding items; never scan PDV once per delivery.
 WITH visible_couriers AS MATERIALIZED (
  SELECT c.* FROM public.delivery_couriers c
   WHERE public.delivery_staff() OR (public.has_role(auth.uid(),'courier') AND c.user_id=auth.uid() AND c.active)
 ), reservations AS MATERIALIZED (
  SELECT d.order_id, c.id AS courier_id
  FROM public.delivery_orders d
  LEFT JOIN public.delivery_routes r ON r.id=d.route_id
  JOIN visible_couriers c ON c.id=coalesce(r.courier_id,d.assigned_courier_id)
  WHERE d.status NOT IN ('Entregue','Cancelado')
 ), active_order_ids AS MATERIALIZED (
  SELECT DISTINCT order_id FROM reservations
 ), relevant_orders AS MATERIALIZED (
  SELECT o.value AS order_data, ids.order_id
  FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o(value)
  JOIN active_order_ids ids ON ids.order_id=o.value->>'id'
 ), order_quantities AS MATERIALIZED (
  SELECT o.order_id, coalesce(sum((item->>'qty')::integer),0)::integer AS quantity
  FROM relevant_orders o
  CROSS JOIN LATERAL jsonb_array_elements(coalesce(o.order_data->'items','[]'::jsonb)) item
  WHERE position('marmita' in lower(coalesce(item->>'name','')))>0
  GROUP BY o.order_id
 ), reserved_by_courier AS (
  SELECT r.courier_id, coalesce(sum(q.quantity),0)::integer reserved
  FROM reservations r LEFT JOIN order_quantities q ON q.order_id=r.order_id
  GROUP BY r.courier_id
 )
 SELECT jsonb_build_object(
 'deliveries',result,
 'routes',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM public.delivery_routes r WHERE is_admin OR (public.delivery_staff() AND EXISTS(SELECT 1 FROM public.delivery_orders d WHERE d.route_id=r.id AND d.status NOT IN ('Entregue','Cancelado'))) OR (public.has_role(auth.uid(),'courier') AND EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.id=r.courier_id AND c.user_id=auth.uid() AND c.active))),'[]'),
 'couriers',coalesce((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('open_shift',public.courier_has_open_shift(c.id),'operational_status',CASE WHEN public.courier_has_open_shift(c.id) THEN c.operational_status ELSE 'unavailable' END,'initial_quantity',s.initial_quantity,'remaining_quantity',s.remaining_quantity,'reserved_quantity',coalesce(a.reserved,0),'available_quantity',CASE WHEN s.courier_id IS NULL THEN NULL ELSE s.remaining_quantity-coalesce(a.reserved,0) END,'stock_updated_at',s.updated_at,'product_id',s.product_id,'product_name',s.product_name,'journey_id',s.journey_id,'journey_status',s.journey_status)) FROM visible_couriers c LEFT JOIN public.courier_marmita_stock s ON s.courier_id=c.id LEFT JOIN reserved_by_courier a ON a.courier_id=c.id),'[]'),
 'marmita_products',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name') ORDER BY p->>'name') FROM jsonb_array_elements(coalesce(snapshot->'products','[]'::jsonb)) p WHERE lower(trim(p->>'category'))='marmitas' AND coalesce(p->>'active','true')='true'),'[]')
 ) INTO board;
 RETURN board;
END;
$function$;

REVOKE ALL ON FUNCTION public.read_delivery_board_scoped(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_delivery_board_scoped(boolean) TO authenticated,service_role;
COMMIT;
