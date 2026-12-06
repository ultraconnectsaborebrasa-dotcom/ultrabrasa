CREATE OR REPLACE FUNCTION public.guard_terminal_pdv_orders()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o jsonb; prev jsonb;
BEGIN IF current_setting('app.person_purge',true)='on' AND public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
 FOR o, prev IN SELECT n.v, p.v FROM jsonb_array_elements(NEW.data->'orders') n(v)
   LEFT JOIN jsonb_array_elements(coalesce(OLD.data->'orders','[]')) p(v) ON p.v->>'id'=n.v->>'id'
   WHERE n.v IS DISTINCT FROM p.v LOOP
 IF prev->>'status'='cancelado' AND o->>'status'<>'cancelado' THEN RAISE EXCEPTION 'Pedido cancelado não pode ser reaberto'; END IF;
 IF o->>'status'='cancelado' AND prev->>'status' IS DISTINCT FROM 'cancelado' THEN
 UPDATE public.whatsapp_order_requests SET status='cancelled',closed_reason=coalesce(o->>'closedReason','Cancelado no PDV'),closed_at=now(),closed_by=auth.uid(),closed_by_name=o->>'closedByName',updated_at=now() WHERE order_id=o->>'id' AND status NOT IN ('rejected','cancelled');
 UPDATE public.whatsapp_jobs SET state='cancelled',lease_until=NULL WHERE state IN ('pending','running') AND (payload->>'orderId'=o->>'id' OR payload->>'requestId' IN (SELECT id::text FROM public.whatsapp_order_requests WHERE order_id=o->>'id'));
 END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]')) old_o(v)
   LEFT JOIN jsonb_array_elements(NEW.data->'orders') new_o(w) ON w->>'id'=v->>'id'
   WHERE v->>'status'='cancelado' AND w IS NULL) THEN RAISE EXCEPTION 'Preserve o histórico dos pedidos cancelados'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.sync_pdv_deliveries()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$ DECLARE o jsonb; prev jsonb; cid uuid; digits text; a jsonb; BEGIN
FOR o, prev IN SELECT n.v, p.v FROM jsonb_array_elements(NEW.data->'orders') n(v)
  LEFT JOIN jsonb_array_elements(coalesce(OLD.data->'orders','[]')) p(v) ON p.v->>'id'=n.v->>'id'
  WHERE n.v->>'type'='Delivery' AND n.v IS DISTINCT FROM p.v LOOP
IF prev IS NULL OR o->'delivery' IS DISTINCT FROM prev->'delivery' THEN
PERFORM public.validate_delivery_input(o->'delivery'); a=o->'delivery'->'address'; cid=nullif(o->>'customerId','')::uuid;
IF cid IS NULL THEN digits=regexp_replace(coalesce(o->>'customerPhone',''),'[^0-9]','','g'); IF length(digits) IN (10,11) THEN digits='55'||digits; END IF;
IF digits<>'' AND digits !~ '^[1-9][0-9]{9,14}$' THEN RAISE EXCEPTION 'WhatsApp inválido'; END IF;
IF digits<>'' THEN INSERT INTO public.pdv_customers(name,phone) VALUES(left(coalesce(o->>'customer',''),120),digits) ON CONFLICT(phone) DO UPDATE SET updated_at=now() RETURNING id INTO cid;
ELSE INSERT INTO public.pdv_customers(name) VALUES(left(coalesce(o->>'customer',''),120)) RETURNING id INTO cid; END IF; END IF;
IF NOT EXISTS(SELECT 1 FROM public.delivery_addresses WHERE customer_id=cid AND address=a) THEN INSERT INTO public.delivery_addresses(customer_id,address) VALUES(cid,a); END IF;
INSERT INTO public.delivery_orders(order_id,customer_id,customer,phone,address,payment_method,cash_for,created_at,status) VALUES(o->>'id',cid,coalesce(o->>'customer',''),coalesce(o->>'customerPhone',''),a,coalesce(o->'delivery'->>'paymentMethod','Pix'),coalesce(nullif(o->'delivery'->>'cashFor',''),'0')::numeric,to_timestamp((o->>'createdAt')::numeric/1000),CASE WHEN o->>'status'='cancelado' THEN 'Cancelado' WHEN o->>'status' IN ('pronto','pago','entregue') THEN 'Pronto para entrega' ELSE 'Aguardando preparo' END) ON CONFLICT(order_id) DO UPDATE SET customer=EXCLUDED.customer,phone=EXCLUDED.phone,address=EXCLUDED.address,payment_method=EXCLUDED.payment_method,cash_for=EXCLUDED.cash_for;
END IF;
IF o->>'status'='cancelado' THEN
 UPDATE public.delivery_orders SET status='Cancelado', route_id=NULL, assigned_courier_id=NULL
  WHERE order_id=o->>'id' AND (status<>'Cancelado' OR route_id IS NOT NULL OR assigned_courier_id IS NOT NULL);
ELSE
 UPDATE public.delivery_orders SET status='Pronto para entrega'
  WHERE order_id=o->>'id' AND o->>'status' IN ('pronto','pago','entregue') AND status='Aguardando preparo';
END IF;
END LOOP; RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.enqueue_courier_beverage_update()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o jsonb; prev jsonb; d public.delivery_orders; cid uuid; amount integer; old_amount integer;
BEGIN
 FOR o, prev IN SELECT n.v, p.v FROM jsonb_array_elements(NEW.data->'orders') n(v)
   JOIN jsonb_array_elements(coalesce(OLD.data->'orders','[]')) p(v) ON p.v->>'id'=n.v->>'id'
   WHERE n.v->>'type'='Delivery' AND n.v->>'status' IN ('aberta','cozinha','pronto','entrega') AND n.v->'items' IS DISTINCT FROM p.v->'items' LOOP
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
END $function$;