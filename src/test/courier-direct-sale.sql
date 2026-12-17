-- Venda direta do entregador: tudo é desfeito pelo RAISE final (TEST_OK) ou por qualquer falha.
DO $$
DECLARE actor uuid; driver uuid; req uuid=gen_random_uuid(); r jsonb; before_stock integer; after_stock integer; price numeric; o jsonb; rows jsonb; blocked boolean; msg text; left_qty integer;
BEGIN
 SELECT c.user_id,c.id INTO actor,driver FROM public.delivery_couriers c JOIN public.courier_time_entries t ON t.courier_id=c.id AND t.exit_at IS NULL JOIN public.user_roles u ON u.user_id=c.user_id AND u.role='courier' WHERE c.active LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test needs a courier with an open shift'; END IF;
 INSERT INTO public.courier_marmita_stock(courier_id,initial_quantity,remaining_quantity,product_id,product_name,journey_id,journey_status) VALUES(driver,3,3,'product-marmita-completa','Marmita completa',gen_random_uuid(),'on_route')
 ON CONFLICT(courier_id) DO UPDATE SET remaining_quantity=3+(SELECT coalesce(sum(public.delivery_marmita_quantity(d.order_id)),0)::integer FROM public.delivery_orders d LEFT JOIN public.delivery_routes x ON x.id=d.route_id WHERE d.status NOT IN ('Entregue','Cancelado') AND coalesce(x.courier_id,d.assigned_courier_id)=driver),journey_status='on_route';
 SELECT (p->>'stock')::integer,(p->>'price')::numeric INTO before_stock,price FROM public.pdv_state s, jsonb_array_elements(s.data->'products') p WHERE s.id=1 AND p->>'id'='product-marmita-completa';
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 blocked=false; BEGIN PERFORM public.courier_direct_sale(gen_random_uuid(),4,'Dinheiro',''); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT; blocked=msg='Marmitas livres insuficientes: 3 disponível(is)'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Sold more than free stock: %',msg; END IF;
 blocked=false; BEGIN PERFORM public.courier_direct_sale(gen_random_uuid(),1,'Fiado',''); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT; blocked=msg='Forma de pagamento inválida'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Invalid method accepted: %',msg; END IF;
 r=public.courier_direct_sale(req,2,'Dinheiro','Maria');
 IF (r->>'amount')::numeric<>round(price*2,2) THEN RAISE EXCEPTION 'Wrong amount %',r; END IF;
 r=public.courier_direct_sale(req,2,'Dinheiro','Maria');
 IF NOT (r->>'repeated')::boolean THEN RAISE EXCEPTION 'Repeated request created another sale'; END IF;
 SELECT remaining_quantity-(SELECT coalesce(sum(public.delivery_marmita_quantity(d.order_id)),0)::integer FROM public.delivery_orders d LEFT JOIN public.delivery_routes x ON x.id=d.route_id WHERE d.status NOT IN ('Entregue','Cancelado') AND coalesce(x.courier_id,d.assigned_courier_id)=driver) INTO left_qty FROM public.courier_marmita_stock WHERE courier_id=driver;
 IF left_qty<>1 THEN RAISE EXCEPTION 'Courier free stock should be 1, got %',left_qty; END IF;
 SELECT (p->>'stock')::integer INTO after_stock FROM public.pdv_state s, jsonb_array_elements(s.data->'products') p WHERE s.id=1 AND p->>'id'='product-marmita-completa';
 IF before_stock IS NOT NULL AND after_stock<>before_stock-2 THEN RAISE EXCEPTION 'PDV stock % -> %',before_stock,after_stock; END IF;
 SELECT v INTO o FROM public.pdv_state s, jsonb_array_elements(s.data->'orders') v WHERE s.id=1 AND v->>'id'='courier-sale-'||req;
 IF o->>'status'<>'retirado' OR o->>'paymentStatus'<>'pago' OR o->'payments'->0->>'courierId'<>driver::text OR (o->'payments'->0->>'amount')::numeric<>round(price*2,2) THEN RAISE EXCEPTION 'Order not settled: %',o; END IF;
 rows=public.read_courier_settlement();
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(rows) e WHERE e->>'order_id'='courier-sale-'||req AND e->>'category'='cash' AND (e->>'amount')::numeric=round(price*2,2) AND e->>'courier_id'=driver::text AND e->>'shift_id' IS NOT NULL) THEN RAISE EXCEPTION 'Sale missing from settlement'; END IF;
 IF (SELECT count(*) FROM jsonb_array_elements(rows) e WHERE e->>'order_id'='courier-sale-'||req)<>1 THEN RAISE EXCEPTION 'Sale duplicated in settlement'; END IF;
 IF jsonb_array_length(public.read_courier_direct_sales()->'sales')<1 THEN RAISE EXCEPTION 'Own sales list empty'; END IF;
 RAISE EXCEPTION 'TEST_OK amount=% number=% kitchen=%',r->>'amount',r->>'number',o->'kitchen'->>'number';
END $$;
