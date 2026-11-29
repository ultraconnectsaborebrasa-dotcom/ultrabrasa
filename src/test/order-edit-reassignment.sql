-- Run on a privileged test connection. All fixture data and changes roll back.
BEGIN;
DO $test$
DECLARE
 actor uuid; c1 uuid := gen_random_uuid(); c2 uuid := gen_random_uuid();
 r1 uuid := gen_random_uuid(); r2 uuid := gen_random_uuid(); did uuid;
 address jsonb := '{"street":"Rua Teste","number":"1","neighborhood":"Centro","city":"Eunápolis","state":"BA","latitude":"","longitude":""}';
 board jsonb; result jsonb; reserved integer;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test requires an admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 INSERT INTO public.delivery_couriers(id,name,phone) VALUES(c1,'Teste origem',''),(c2,'Teste destino','');
 INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end)
 VALUES(c1,actor,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'morning','11:00','14:00'),(c2,actor,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'morning','11:00','14:00');
 INSERT INTO public.courier_marmita_stock(courier_id,initial_quantity,remaining_quantity,product_id,product_name)
 VALUES(c1,5,5,'verify-marmita','Marmita teste'),(c2,4,4,'verify-marmita','Marmita teste');
 UPDATE public.pdv_state SET data=jsonb_set(jsonb_set(data,'{products}',(data->'products')||'[{"id":"verify-marmita","name":"Marmita teste","price":19.9,"stock":10,"active":true},{"id":"verify-drink","name":"Refrigerante teste","price":6,"stock":10,"active":true}]'::jsonb),'{orders}',(data->'orders')||jsonb_build_array(jsonb_build_object('id','verify-edit-reassignment','number',999991,'type','Delivery','status','pronto','customer','Teste','customerPhone','','createdAt',floor(extract(epoch FROM now())*1000),'payments','[]'::jsonb,'items','[{"uid":"vm","productId":"verify-marmita","name":"Marmita teste","qty":2,"price":19.9},{"uid":"vd","productId":"verify-drink","name":"Refrigerante teste","qty":1,"price":6}]'::jsonb,'delivery',jsonb_build_object('address',address,'paymentMethod','Pix','cashFor','0')))),revision=revision+1 WHERE id=1;
 SELECT id INTO did FROM public.delivery_orders WHERE order_id='verify-edit-reassignment';
 INSERT INTO public.delivery_routes(id,name,courier_id,origin) VALUES(r1,'Entregas · Teste origem',c1,'Loja'),(r2,'Entregas · Teste destino',c2,'Loja');
 UPDATE public.delivery_orders SET route_id=r1,assigned_courier_id=c1,position=1 WHERE id=did;
 INSERT INTO public.delivery_orders(order_id,customer,phone,address,payment_method,cash_for,status,route_id,assigned_courier_id,position)
 VALUES('verify-existing-stop','Teste','','{}','Pix',0,'Pronto para entrega',r2,c2,1);
 PERFORM public.update_pdv_open_order('verify-edit-reassignment','[{"uid":"vm","productId":"verify-marmita","qty":1},{"uid":"vd","productId":"verify-drink","qty":1}]','');
 board=public.read_delivery_board();
 SELECT (value->>'reserved_quantity')::integer INTO reserved FROM jsonb_array_elements(board->'couriers') WHERE value->>'id'=c1::text;
 IF reserved<>1 THEN RAISE EXCEPTION 'Expected 1 reserved after reducing quantity, got %',reserved; END IF;
 IF (SELECT (value->>'stock')::integer FROM public.pdv_state,jsonb_array_elements(data->'products') WHERE value->>'id'='verify-marmita')<>11 THEN RAISE EXCEPTION 'Store stock was not restored'; END IF;
 IF public.transfer_delivery(did,c2)<>r2 THEN RAISE EXCEPTION 'Expected existing recipient route'; END IF;
 IF (SELECT position FROM public.delivery_orders WHERE id=did)<>2 THEN RAISE EXCEPTION 'Expected appended second stop'; END IF;
 board=public.read_delivery_board();
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(board->'couriers') c WHERE c->>'id'=c1::text AND (c->>'available_quantity')::integer=5) THEN RAISE EXCEPTION 'Old courier reservation not released'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(board->'couriers') c WHERE c->>'id'=c2::text AND (c->>'available_quantity')::integer=3) THEN RAISE EXCEPTION 'New courier reservation not applied'; END IF;
 PERFORM public.update_pdv_open_order('verify-edit-reassignment','[{"uid":"vd","productId":"verify-drink","qty":1}]','');
 board=public.read_delivery_board();
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(board->'couriers') c WHERE c->>'id'=c2::text AND (c->>'available_quantity')::integer=4) THEN RAISE EXCEPTION 'Removal did not release remaining reservation'; END IF;
 IF (SELECT remaining_quantity FROM public.courier_marmita_stock WHERE courier_id=c1)<>5 OR (SELECT remaining_quantity FROM public.courier_marmita_stock WHERE courier_id=c2)<>4 THEN RAISE EXCEPTION 'Physical stock changed unexpectedly'; END IF;
 IF (SELECT count(*) FROM public.delivery_orders WHERE order_id='verify-edit-reassignment')<>1 THEN RAISE EXCEPTION 'Delivery was duplicated'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_operational_events WHERE delivery_id=did AND event='transfer' AND from_courier_id=c1 AND to_courier_id=c2) THEN RAISE EXCEPTION 'Transfer audit missing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.courier_push_jobs WHERE delivery_id=did AND courier_id=c2 AND notification_data='{}'::jsonb) THEN RAISE EXCEPTION 'Normal assignment notice missing'; END IF;
END $test$;
ROLLBACK;