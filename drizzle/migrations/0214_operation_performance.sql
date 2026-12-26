-- Aditivo: nenhuma baixa, pedido ou dado é modificado. Aplicar apenas após aprovação.
CREATE INDEX IF NOT EXISTS payment_receipts_state_received_idx ON public.payment_receipts (state,received_at DESC,id DESC) INCLUDE (order_id);
CREATE INDEX IF NOT EXISTS delivery_orders_active_route_idx ON public.delivery_orders (route_id) WHERE status NOT IN ('Entregue','Cancelado');
CREATE OR REPLACE FUNCTION public.read_delivery_board_scoped(p_active_only boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; is_admin boolean; result jsonb;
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
 RETURN jsonb_build_object(
 'deliveries',result,
 'routes',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM public.delivery_routes r WHERE is_admin OR (public.delivery_staff() AND EXISTS(SELECT 1 FROM public.delivery_orders d WHERE d.route_id=r.id AND d.status NOT IN ('Entregue','Cancelado'))) OR (public.has_role(auth.uid(),'courier') AND EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.id=r.courier_id AND c.user_id=auth.uid() AND c.active))),'[]'),
 'couriers',coalesce((SELECT jsonb_agg(to_jsonb(c)||jsonb_build_object('open_shift',public.courier_has_open_shift(c.id),'operational_status',CASE WHEN public.courier_has_open_shift(c.id) THEN c.operational_status ELSE 'unavailable' END,'initial_quantity',s.initial_quantity,'remaining_quantity',s.remaining_quantity,'reserved_quantity',a.reserved,'available_quantity',CASE WHEN s.courier_id IS NULL THEN NULL ELSE s.remaining_quantity-a.reserved END,'stock_updated_at',s.updated_at,'product_id',s.product_id,'product_name',s.product_name,'journey_id',s.journey_id,'journey_status',s.journey_status)) FROM public.delivery_couriers c LEFT JOIN public.courier_marmita_stock s ON s.courier_id=c.id LEFT JOIN LATERAL(SELECT coalesce(sum(public.delivery_marmita_quantity(d.order_id)),0)::integer reserved FROM public.delivery_orders d LEFT JOIN public.delivery_routes r ON r.id=d.route_id WHERE d.status NOT IN ('Entregue','Cancelado') AND coalesce(r.courier_id,d.assigned_courier_id)=c.id) a ON true WHERE public.delivery_staff() OR (public.has_role(auth.uid(),'courier') AND c.user_id=auth.uid() AND c.active)),'[]'),
 'marmita_products',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name') ORDER BY p->>'name') FROM jsonb_array_elements(coalesce(snapshot->'products','[]'::jsonb)) p WHERE lower(trim(p->>'category'))='marmitas' AND coalesce(p->>'active','true')='true'),'[]')
 );
END;
$function$;

REVOKE ALL ON FUNCTION public.read_delivery_board_scoped(boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_delivery_board_scoped(boolean) TO authenticated,service_role;

-- Manter a assinatura e autorização legadas, inclusive para impressão, caixa e APK antigos.
CREATE OR REPLACE FUNCTION public.read_delivery_board() RETURNS jsonb
LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
 SELECT public.read_delivery_board_scoped(false);
$$;
REVOKE ALL ON FUNCTION public.read_delivery_board() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_delivery_board() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.search_pdv_order_history(p_query text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 q text := trim(coalesce(p_query,''));
 norm text; digits text; words text[]; numeric_only boolean; phone_like boolean; result jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente o administrador ou o caixa pode consultar o histórico dos pedidos'; END IF;
 IF length(q)>80 THEN RAISE EXCEPTION 'Busca muito longa'; END IF;
 norm := public.pdv_search_text(q);
 digits := regexp_replace(q,'[^0-9]','','g');
 numeric_only := q ~ '^#?\s*[0-9]{1,6}$';
 phone_like := q ~ '^[0-9\s()+-]+$' AND length(digits)>=4;
 IF NOT numeric_only AND NOT phone_like AND length(norm)<2 THEN RETURN jsonb_build_object('total',0,'orders','[]'::jsonb); END IF;
 words := string_to_array(norm,' ');
 WITH matched AS (
  SELECT o FROM public.pdv_state s, jsonb_array_elements(coalesce(s.data->'orders','[]'::jsonb)) o
  WHERE s.id=1 AND (
   (numeric_only AND (o->>'number'=ltrim(digits,'0') OR o->'kitchen'->>'number'=ltrim(digits,'0')))
   OR (phone_like AND (strpos(regexp_replace(coalesce(o->>'customerPhone',''),'[^0-9]','','g'),digits)>0
       OR (length(digits)>=10 AND length(regexp_replace(coalesce(o->>'customerPhone',''),'[^0-9]','','g'))>=8 AND right(regexp_replace(o->>'customerPhone','[^0-9]','','g'),8)=right(digits,8))))
   OR (NOT numeric_only AND NOT phone_like AND NOT EXISTS(SELECT 1 FROM unnest(words) w WHERE strpos(public.pdv_search_text(coalesce(o->>'customer','')||' '||coalesce(o->>'number','')),w)=0))
  )
 ), page AS (SELECT o FROM matched ORDER BY CASE WHEN numeric_only AND o->>'number'=ltrim(digits,'0') THEN 0 ELSE 1 END, (o->>'createdAt')::numeric DESC NULLS LAST LIMIT 25)
 SELECT jsonb_build_object('total',(SELECT count(*) FROM matched),'orders',coalesce((SELECT jsonb_agg(jsonb_build_object(
   'id',o->>'id','number',o->'number','kitchenNumber',o->'kitchen'->'number','kitchenShift',o->'kitchen'->>'shift',
   'type',o->>'type','tableNumber',o->'tableNumber','customer',coalesce(o->>'customer',''),'customerPhone',coalesce(o->>'customerPhone',''),
   'status',o->>'status','paymentStatus',o->>'paymentStatus','createdAt',o->'createdAt','paidAt',o->'paidAt',
   'sellerName',o->>'sellerName','source',o->>'source','note',coalesce(o->>'note',''),
   'address',o->'delivery'->'address',
   'items',coalesce((SELECT jsonb_agg(jsonb_build_object('name',i->>'name','qty',i->'qty','price',i->'price','note',coalesce(i->>'note',''))) FROM jsonb_array_elements(coalesce(o->'items','[]'::jsonb)) i),'[]'::jsonb),
   'discount',coalesce((o->>'discount')::numeric,0),'fee',coalesce((o->>'fee')::numeric,0),'extraFee',coalesce((o->>'extraFee')::numeric,0),'serviceAmount',coalesce((o->>'serviceAmount')::numeric,0),
   'total',greatest(0,coalesce((SELECT sum((i->>'price')::numeric*(i->>'qty')::numeric) FROM jsonb_array_elements(coalesce(o->'items','[]'::jsonb)) i),0)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0)),
   'balanceDue',coalesce((o->>'balanceDue')::numeric,0),'refundDue',coalesce((o->>'refundDue')::numeric,0),
   'invoiceIssued',coalesce((o->'invoice'->>'issued')::boolean,false),'invoiceNumber',o->'invoice'->>'number',
   'paidByName',coalesce(nullif(o->>'paidByName',''),(SELECT display_name FROM public.profiles WHERE id::text=o->>'paidBy'),(SELECT display_name FROM public.profiles WHERE id::text=o->>'cashierId')),
   'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('method',p->>'method','amount',coalesce((p->>'amount')::numeric,0),'at',p->'at',
      'byName',coalesce(nullif(p->>'byName',''),nullif(p->>'confirmedByName',''),(SELECT display_name FROM public.profiles WHERE id::text=p->>'by')),
      'courierName',(SELECT name FROM public.delivery_couriers WHERE id::text=p->>'courierId'),
      'employeeName',p->>'employeeName','origin',p->>'origin','verification',p->>'verification')) FROM jsonb_array_elements(coalesce(o->'payments','[]'::jsonb)) p),'[]'::jsonb),
   'cancel',CASE WHEN o->>'status'='cancelado' THEN jsonb_build_object('reason',o->>'closedReason','at',o->'closedAt','byName',coalesce(nullif(o->>'closedByName',''),(SELECT display_name FROM public.profiles WHERE id::text=o->>'closedBy')),'hadPayment',coalesce((o->>'paymentResolutionRequired')::boolean,false)) END,
   'edits',coalesce((SELECT jsonb_agg(jsonb_build_object('at',e->'at','byName',e->>'byName',
      'before',(SELECT jsonb_agg(jsonb_build_object('name',i->>'name','qty',i->'qty')) FROM jsonb_array_elements(coalesce(e->'before'->'items','[]'::jsonb)) i),
      'after',(SELECT jsonb_agg(jsonb_build_object('name',i->>'name','qty',i->'qty')) FROM jsonb_array_elements(coalesce(e->'after'->'items','[]'::jsonb)) i))) FROM jsonb_array_elements(coalesce(o->'editAudit','[]'::jsonb)) e),'[]'::jsonb),
   'adjustments',coalesce((SELECT jsonb_agg(jsonb_build_object('at',a->'at','byName',(SELECT display_name FROM public.profiles WHERE id::text=a->>'actor'),'discount',coalesce((a->>'discount')::numeric,0),'extra',coalesce((a->>'extra')::numeric,0),'oldDiscount',coalesce((a->>'oldDiscount')::numeric,0),'oldExtra',coalesce((a->>'oldExtra')::numeric,0))) FROM jsonb_array_elements(coalesce(o->'valueAdjustments','[]'::jsonb)) a),'[]'::jsonb),
   'delivery',(SELECT jsonb_build_object('status',d.status,'courierName',(SELECT name FROM public.delivery_couriers WHERE id=d.assigned_courier_id),
      'departedAt',d.departed_at,'arrivedAt',d.arrived_at,'deliveredAt',d.delivered_at,'problem',d.problem,
      'customerPaidReportedAt',d.customer_paid_reported_at,'receiptAnswer',d.receipt_answer,'receiptAnsweredAt',d.receipt_answered_at,
      'events',coalesce((SELECT jsonb_agg(x.ev ORDER BY x.created_at) FROM (SELECT ev.created_at,jsonb_build_object('event',ev.event,'at',ev.created_at,
         'byName',coalesce((SELECT display_name FROM public.profiles WHERE id=ev.actor_id),ev.details->>'actor_name'),
         'fromCourier',(SELECT name FROM public.delivery_couriers WHERE id=ev.from_courier_id),'toCourier',(SELECT name FROM public.delivery_couriers WHERE id=coalesce(ev.to_courier_id,ev.courier_id)),
         'previousStatus',ev.details->>'previous_status','newStatus',ev.details->>'new_status') ev FROM public.delivery_operational_events ev WHERE ev.delivery_id=d.id ORDER BY ev.created_at DESC LIMIT 40) x),'[]'::jsonb))
      FROM public.delivery_orders d WHERE d.order_id=o->>'id' LIMIT 1),
   'receipts',coalesce((SELECT jsonb_agg(jsonb_build_object('state',r.state,'amount',r.amount,'receivedAt',r.received_at,'reviewedAt',r.reviewed_at,'reviewedByName',(SELECT display_name FROM public.profiles WHERE id=r.reviewed_by),
      'events',coalesce((SELECT jsonb_agg(jsonb_build_object('action',re.action,'reason',re.reason,'byName',re.actor_name,'at',re.created_at) ORDER BY re.created_at) FROM public.payment_receipt_events re WHERE re.receipt_id=r.id),'[]'::jsonb)) ORDER BY r.received_at) FROM public.payment_receipts r WHERE r.order_id=o->>'id'),'[]'::jsonb)
  ) ORDER BY CASE WHEN numeric_only AND o->>'number'=ltrim(digits,'0') THEN 0 ELSE 1 END, (o->>'createdAt')::numeric DESC NULLS LAST) FROM page),'[]'::jsonb)) INTO result;
 RETURN result;
END $function$;
REVOKE ALL ON FUNCTION public.search_pdv_order_history(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.search_pdv_order_history(text) TO authenticated,service_role;
