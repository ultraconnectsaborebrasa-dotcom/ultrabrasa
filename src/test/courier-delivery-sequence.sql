-- Transactional integration test for the shared courier queue; all fixture data rolls back.
BEGIN;
DO $test$
DECLARE actor uuid; c1 uuid:=gen_random_uuid(); c2 uuid:=gen_random_uuid(); r1 uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid(); r9 uuid:=gen_random_uuid();
 d1 uuid; d2 uuid; d3 uuid; d4 uuid; blocked boolean;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test needs an admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 INSERT INTO public.delivery_couriers(id,name,phone) VALUES(c1,'Teste fila A',''),(c2,'Teste fila B','');
 INSERT INTO public.delivery_routes(id,name,courier_id,created_at) VALUES(r1,'Lote 1',c1,now()-interval '3 min'),(r2,'Lote 2',c1,now()-interval '2 min'),(r3,'Lote 3',c1,now()-interval '1 min'),(r9,'Lote B',c2,now());
 INSERT INTO public.delivery_orders(order_id,status,route_id,assigned_courier_id,position) VALUES('queue-test-1','Pronto para entrega',r1,c1,1) RETURNING id INTO d1;
 INSERT INTO public.delivery_orders(order_id,status,route_id,assigned_courier_id,position) VALUES('queue-test-2','Pronto para entrega',r2,c1,1) RETURNING id INTO d2;
 INSERT INTO public.delivery_orders(order_id,status,route_id,assigned_courier_id,position) VALUES('queue-test-3','Pronto para entrega',r3,c1,1) RETURNING id INTO d3;

 -- Stale expected order is rejected and nothing is written.
 blocked:=false; BEGIN PERFORM public.reorder_courier_deliveries(c1,ARRAY[d2,d1,d3],ARRAY[d3,d1,d2]); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked OR EXISTS(SELECT 1 FROM public.delivery_orders WHERE id IN(d1,d2,d3) AND courier_sequence IS NOT NULL) THEN RAISE EXCEPTION 'Stale expected order must be rejected'; END IF;
 -- Missing or duplicated stops are rejected.
 blocked:=false; BEGIN PERFORM public.reorder_courier_deliveries(c1,ARRAY[d1,d2,d3],ARRAY[d3,d3,d1]); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Duplicates must be rejected'; END IF;

 -- Reorder across three batches without moving any stop between routes.
 PERFORM public.reorder_courier_deliveries(c1,ARRAY[d1,d2,d3],ARRAY[d3,d1,d2]);
 IF (SELECT array_agg(id ORDER BY courier_sequence) FROM public.delivery_orders WHERE id IN(d1,d2,d3))<>ARRAY[d3,d1,d2] THEN RAISE EXCEPTION 'Shared order not saved'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d1 AND route_id=r1 AND position=1) OR NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d2 AND route_id=r2 AND position=1)
  OR NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d3 AND route_id=r3 AND position=1) THEN RAISE EXCEPTION 'Batches or internal positions changed'; END IF;

 -- A new stop in the oldest batch enters at the end of the queue.
 INSERT INTO public.delivery_orders(order_id,status,route_id,assigned_courier_id,position) VALUES('queue-test-4','Pronto para entrega',r1,c1,2) RETURNING id INTO d4;
 PERFORM public.reorder_courier_deliveries(c1,ARRAY[d3,d1,d2,d4],ARRAY[d4,d3,d1,d2]);
 IF (SELECT array_agg(id ORDER BY courier_sequence) FROM public.delivery_orders WHERE id IN(d1,d2,d3,d4))<>ARRAY[d4,d3,d1,d2] THEN RAISE EXCEPTION 'New stop did not enter at the end'; END IF;

 -- Arrival protection: no reordering while a stop has a confirmed arrival.
 UPDATE public.delivery_orders SET arrived_at=now() WHERE id=d3;
 blocked:=false; BEGIN PERFORM public.reorder_courier_deliveries(c1,ARRAY[d4,d3,d1,d2],ARRAY[d3,d4,d1,d2]); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Confirmed arrival must block reordering'; END IF;
 UPDATE public.delivery_orders SET arrived_at=NULL WHERE id=d3;

 -- Transfer: the stop leaves this queue with no stale position and enters the other courier's queue at the end.
 UPDATE public.delivery_orders SET route_id=r9,assigned_courier_id=c2 WHERE id=d1;
 IF (SELECT courier_sequence FROM public.delivery_orders WHERE id=d1) IS NOT NULL THEN RAISE EXCEPTION 'Transfer kept a stale position'; END IF;
 -- Completion and cancellation leave the queue.
 UPDATE public.delivery_orders SET status='Cancelado' WHERE id=d2;
 IF (SELECT courier_sequence FROM public.delivery_orders WHERE id=d2) IS NOT NULL THEN RAISE EXCEPTION 'Closed stop kept a position'; END IF;
 PERFORM public.reorder_courier_deliveries(c1,ARRAY[d4,d3],ARRAY[d3,d4]);
 IF (SELECT array_agg(id ORDER BY courier_sequence) FROM public.delivery_orders WHERE route_id IN(r1,r2,r3) AND courier_sequence IS NOT NULL)<>ARRAY[d3,d4] THEN RAISE EXCEPTION 'Queue kept a closed or transferred stop'; END IF;
 IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE route_id IN(r1,r2,r3) AND courier_sequence IS NOT NULL GROUP BY courier_sequence HAVING count(*)>1) THEN RAISE EXCEPTION 'Duplicate positions'; END IF;
 -- A whole batch handed to another courier also drops its positions.
 UPDATE public.delivery_routes SET courier_id=c2 WHERE id=r3;
 IF (SELECT courier_sequence FROM public.delivery_orders WHERE id=d3) IS NOT NULL THEN RAISE EXCEPTION 'Batch handover kept a stale position'; END IF;
 IF (SELECT count(*) FROM public.delivery_routes WHERE id IN(r1,r2,r3,r9))<>4 THEN RAISE EXCEPTION 'Routes must stay intact'; END IF;

 -- Someone without a delivery role cannot reorder.
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',current_setting('request.jwt.claim.sub'),'role','authenticated')::text,true);
 blocked:=false; BEGIN PERFORM public.reorder_courier_deliveries(c2,ARRAY[d1,d3],ARRAY[d3,d1]); EXCEPTION WHEN OTHERS THEN blocked:=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unauthorised reorder must be rejected'; END IF;
END $test$;
ROLLBACK;
