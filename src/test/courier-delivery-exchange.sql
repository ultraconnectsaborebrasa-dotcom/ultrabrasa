-- Transactional integration test; all fixture data rolls back.
BEGIN;
DO $test$
DECLARE actor uuid; c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); r1 uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); d1 uuid; d2 uuid; snapshot jsonb; blocked boolean;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test needs an admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 INSERT INTO public.delivery_couriers(id,name,phone) VALUES(c1,'Teste troca A',''),(c2,'Teste troca B','');
 INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end) VALUES(c1,actor,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'morning','11:00','14:00'),(c2,actor,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'morning','11:00','14:00');
 INSERT INTO public.courier_marmita_stock(courier_id,initial_quantity,remaining_quantity,product_id,product_name) VALUES(c1,1,1,'verify-swap-marmita','Marmita teste'),(c2,1,1,'verify-swap-marmita','Marmita teste');
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(
 jsonb_build_object('id','verify-swap-a','number',999981,'type','Delivery','status','pronto','customer','Teste A','createdAt',floor(extract(epoch FROM now())*1000),'payments','[]'::jsonb,'items','[{"uid":"sa","productId":"verify-swap-marmita","name":"Marmita teste","qty":1,"price":19.9}]'::jsonb,'delivery','{"address":{"street":"Rua teste","number":"1","neighborhood":"Centro","city":"Eunápolis"},"paymentMethod":"Pix","cashFor":"0"}'::jsonb),
 jsonb_build_object('id','verify-swap-b','number',999982,'type','Delivery','status','pronto','customer','Teste B','createdAt',floor(extract(epoch FROM now())*1000),'payments','[]'::jsonb,'items','[{"uid":"sb","productId":"verify-swap-marmita","name":"Marmita teste","qty":1,"price":19.9}]'::jsonb,'delivery','{"address":{"street":"Rua teste","number":"2","neighborhood":"Centro","city":"Eunápolis"},"paymentMethod":"Dinheiro","cashFor":"0"}'::jsonb))),revision=revision+1 WHERE id=1;
 SELECT id INTO d1 FROM public.delivery_orders WHERE order_id='verify-swap-a';
 SELECT id INTO d2 FROM public.delivery_orders WHERE order_id='verify-swap-b';
 INSERT INTO public.delivery_routes(id,name,courier_id,origin) VALUES(r1,'Entregas · Teste troca A',c1,'Loja'),(r2,'Entregas · Teste troca B',c2,'Loja');
 UPDATE public.delivery_orders SET route_id=r1,assigned_courier_id=c1,position=1 WHERE id=d1;
 UPDATE public.delivery_orders SET route_id=r2,assigned_courier_id=c2,position=2 WHERE id=d2;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 PERFORM public.exchange_courier_deliveries(d1,d2,c1,c2);
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d1 AND route_id=r2 AND assigned_courier_id=c2 AND position=2 AND status='Pronto para entrega') OR NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d2 AND route_id=r1 AND assigned_courier_id=c1 AND position=1) THEN RAISE EXCEPTION 'Both assignments must swap'; END IF;
 IF (SELECT data FROM public.pdv_state WHERE id=1) IS DISTINCT FROM snapshot THEN RAISE EXCEPTION 'PDV orders/payments changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.courier_marmita_stock WHERE courier_id IN(c1,c2) AND remaining_quantity<>1) THEN RAISE EXCEPTION 'Physical stock changed'; END IF;
 IF (SELECT count(*) FROM public.delivery_orders WHERE order_id IN('verify-swap-a','verify-swap-b'))<>2 THEN RAISE EXCEPTION 'Order duplicated'; END IF;
 IF (SELECT count(*) FROM public.delivery_operational_events WHERE delivery_id IN(d1,d2) AND details ? 'exchange_id')<>2 THEN RAISE EXCEPTION 'Exchange audit missing'; END IF;
 blocked=false;
 BEGIN PERFORM public.exchange_courier_deliveries(d1,d2,c1,c2); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Stale assignment must fail'; END IF;
 UPDATE public.courier_marmita_stock SET remaining_quantity=0 WHERE courier_id=c1;
 blocked=false;
 BEGIN PERFORM public.exchange_courier_deliveries(d1,d2,c2,c1); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Insufficient stock must fail'; END IF;
 IF (SELECT assigned_courier_id FROM public.delivery_orders WHERE id=d1)<>c2 OR (SELECT assigned_courier_id FROM public.delivery_orders WHERE id=d2)<>c1 THEN RAISE EXCEPTION 'Failed exchange partially applied'; END IF;
 UPDATE public.courier_marmita_stock SET remaining_quantity=1 WHERE courier_id=c1;
 UPDATE public.courier_time_entries SET exit_at=now() WHERE courier_id=c1 AND exit_at IS NULL;
 blocked=false;
 BEGIN PERFORM public.exchange_courier_deliveries(d1,d2,c2,c1); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Closed shift must fail'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 blocked=false;
 BEGIN PERFORM public.exchange_courier_deliveries(d1,d2,c2,c1); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unauthorized exchange must fail'; END IF;
END $test$;
ROLLBACK;