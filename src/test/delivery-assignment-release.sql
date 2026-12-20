-- All fixtures and transitions are rolled back; no real sales are changed.
BEGIN;
DO $test$
DECLARE actor uuid; cashier uuid; c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); rid uuid:=gen_random_uuid(); did uuid; other uuid; snapshot jsonb; blocked boolean;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 SELECT user_id INTO cashier FROM public.user_roles WHERE role='cashier' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Admin required for test'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO public.delivery_couriers(id,name,phone) VALUES(c1,'Teste retirada A',''),(c2,'Teste retirada B','');
 INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end) VALUES(c1,actor,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'night','18:00','22:00'),(c2,actor,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'night','18:00','22:00');
 INSERT INTO public.courier_marmita_stock(courier_id,initial_quantity,remaining_quantity,product_id,product_name) VALUES(c1,2,2,'verify-release-marmita','Marmita teste'),(c2,2,2,'verify-release-marmita','Marmita teste');
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(jsonb_build_object('id','verify-release-order','number',999971,'type','Delivery','status','pronto','customer','Teste retirada','createdAt',floor(extract(epoch FROM now())*1000),'payments','[]'::jsonb,'items','[{"uid":"ra","productId":"verify-release-marmita","name":"Marmita teste","qty":1,"price":19.9}]'::jsonb,'delivery','{"address":{"street":"Rua teste","number":"1","neighborhood":"Centro","city":"Eunápolis"},"paymentMethod":"Pix","cashFor":"0"}'::jsonb))),revision=revision+1 WHERE id=1;
 SELECT id INTO did FROM public.delivery_orders WHERE order_id='verify-release-order';
 INSERT INTO public.delivery_routes(id,name,courier_id,origin) VALUES(rid,'Teste retirada',c1,'Loja');
 UPDATE public.delivery_orders SET route_id=rid,assigned_courier_id=c1,position=1,status='Em rota',arrived_at=now() WHERE id=did;
 INSERT INTO public.delivery_orders(order_id,status,route_id,assigned_courier_id,position) VALUES('verify-release-other','Pronto para entrega',rid,c1,2) RETURNING id INTO other;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 blocked=false;
 BEGIN PERFORM public.release_delivery_assignment(did,c2); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Stale courier accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 blocked=false;
 BEGIN PERFORM public.release_delivery_assignment(did,c1); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unauthorized release accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM public.release_delivery_assignment(did,c1);
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=did AND route_id IS NULL AND assigned_courier_id IS NULL AND status='Pronto para entrega' AND position=0 AND arrived_at IS NULL AND departed_at IS NULL) THEN RAISE EXCEPTION 'Delivery did not return to assignment'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=other AND route_id=rid AND assigned_courier_id=c1 AND position=2) THEN RAISE EXCEPTION 'Unrelated delivery changed'; END IF;
 IF (SELECT data FROM public.pdv_state WHERE id=1) IS DISTINCT FROM snapshot THEN RAISE EXCEPTION 'Sale/payment/stock changed'; END IF;
 IF EXISTS(SELECT 1 FROM public.courier_marmita_stock WHERE courier_id IN(c1,c2) AND remaining_quantity<>2) THEN RAISE EXCEPTION 'Physical stock changed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_operational_events WHERE delivery_id=did AND event='assignment_released' AND actor_id=actor) THEN RAISE EXCEPTION 'Audit missing'; END IF;
 -- Released after departure: the sale returns to the ready stage so Caixa lists it again; nothing else changes.
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'='verify-release-order' THEN value||jsonb_build_object('status','entrega') ELSE value END) FROM jsonb_array_elements(data->'orders'))),revision=revision+1 WHERE id=1;
 UPDATE public.delivery_orders SET route_id=rid,assigned_courier_id=c1,position=1,status='Em rota' WHERE id=did;
 PERFORM public.release_delivery_assignment(did,c1);
 IF (SELECT o->>'status' FROM public.pdv_state, jsonb_array_elements(data->'orders') o WHERE o->>'id'='verify-release-order') IS DISTINCT FROM 'pronto' THEN RAISE EXCEPTION 'Departed sale stayed hidden from Caixa'; END IF;
 IF (SELECT jsonb_agg(o-'status' ORDER BY o->>'id') FROM public.pdv_state, jsonb_array_elements(data->'orders') o) IS DISTINCT FROM (SELECT jsonb_agg(o-'status' ORDER BY o->>'id') FROM jsonb_array_elements(snapshot->'orders') o) THEN RAISE EXCEPTION 'Release changed more than the stage'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=did AND route_id IS NULL AND assigned_courier_id IS NULL AND status='Pronto para entrega') THEN RAISE EXCEPTION 'Departed delivery did not return to assignment'; END IF;
 PERFORM public.transfer_delivery(did,c2);
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=did AND assigned_courier_id=c2 AND route_id IS NOT NULL AND status='Pronto para entrega') THEN RAISE EXCEPTION 'Reassignment failed'; END IF;
 IF cashier IS NOT NULL THEN
 PERFORM set_config('request.jwt.claim.sub',cashier::text,true);
 PERFORM public.release_delivery_assignment(did,c2);
 END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 UPDATE public.delivery_orders SET status='Cancelado' WHERE id=did;
 blocked=false;
 BEGIN PERFORM public.release_delivery_assignment(did,c2); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Closed delivery accepted'; END IF;
 RAISE NOTICE 'Release rules passed: permission, stale assignment, ready queue, unrelated stop, physical stock, sale/payment preservation, audit and reassignment';
END $test$;
ROLLBACK;
