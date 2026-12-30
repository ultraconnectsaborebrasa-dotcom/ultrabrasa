-- Run only in the disposable PostgreSQL fixture, never production.
DO $test$
DECLARE actor uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); other_c uuid:=gen_random_uuid(); r uuid:=gen_random_uuid(); other_r uuid:=gen_random_uuid();
 scan_token uuid:=gen_random_uuid(); ready_token uuid:=gen_random_uuid(); other_token uuid:=gen_random_uuid();
 scan_id uuid:=gen_random_uuid(); ready_id uuid:=gen_random_uuid(); manual_id uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid();
 created timestamptz:=((now() AT TIME ZONE 'America/Bahia')::date+time '18:00') AT TIME ZONE 'America/Bahia';
 ms bigint; base_order jsonb; o jsonb; result jsonb; saved jsonb; rev integer; rejected boolean:=false;
BEGIN
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 ms:=floor(extract(epoch FROM created)*1000);
 base_order:=jsonb_build_object('type','Delivery','customer','Fixture','sellerId',actor::text,'createdAt',ms,'items','[{"uid":"i","productId":"p","name":"Lanche","price":20,"qty":1}]'::jsonb,'payments','[{"method":"Pix","amount":20}]'::jsonb,'paymentStatus','pago','note','');
 INSERT INTO public.pdv_state(id,data) VALUES(1,jsonb_build_object('orders',jsonb_build_array(
  base_order||'{"id":"scan","number":1,"status":"cozinha"}'::jsonb,
  base_order||'{"id":"assigned","number":2,"status":"pronto"}'::jsonb,
  base_order||'{"id":"manual","number":3,"status":"pronto"}'::jsonb,
  base_order||'{"id":"other","number":4,"status":"cozinha"}'::jsonb,
  base_order||'{"id":"table","number":5,"status":"pronto","type":"Mesa"}'::jsonb
 ),'products','[]'::jsonb,'settings','{}'::jsonb));
 INSERT INTO public.delivery_couriers(id,user_id,active,operational_status,name) VALUES(c,actor,true,'available','Fixture'),(other_c,gen_random_uuid(),true,'available','Other');
 INSERT INTO public.delivery_routes(id,courier_id,name) VALUES(r,c,'Fixture'),(other_r,other_c,'Other');
 INSERT INTO public.delivery_orders(id,order_id,created_at,status,route_id,assigned_courier_id,address) VALUES
  (scan_id,'scan',created,'Aguardando preparo',NULL,NULL,'{"street":"Rua teste"}'),
  (ready_id,'assigned',created,'Pronto para entrega',r,c,'{"street":"Rua teste"}'),
  (manual_id,'manual',created,'Pronto para entrega',NULL,NULL,'{"street":"Rua teste"}'),
  (other_id,'other',created,'Aguardando preparo',other_r,other_c,'{"street":"Rua teste"}');
 INSERT INTO public.delivery_qr_codes VALUES('scan',scan_token),('assigned',ready_token),('other',other_token);
 result:=public.claim_night_delivery_qr(scan_token);
 SELECT x INTO saved FROM public.pdv_state, jsonb_array_elements(data->'orders') x WHERE x->>'id'='scan';
 IF saved->>'status'<>'pronto' OR saved->'kitchenQrReleased' IS DISTINCT FROM 'true'::jsonb OR saved->'payments' IS DISTINCT FROM base_order->'payments' OR saved->'items' IS DISTINCT FROM base_order->'items' THEN RAISE EXCEPTION 'QR preparation/payment/items mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=scan_id AND status='Pronto para entrega' AND assigned_courier_id=c AND departed_at IS NULL) THEN RAISE EXCEPTION 'QR triggered departure or failed assignment'; END IF;
 SELECT revision INTO rev FROM public.pdv_state WHERE id=1;
 result:=public.claim_night_delivery_qr(scan_token);
 IF result->>'alreadyAssigned'<>'true' OR (SELECT revision FROM public.pdv_state WHERE id=1)<>rev THEN RAISE EXCEPTION 'Repeated scan not idempotent'; END IF;
 PERFORM public.claim_night_delivery_qr(ready_token);
 IF NOT EXISTS(SELECT 1 FROM public.pdv_state,jsonb_array_elements(data->'orders') x WHERE x->>'id'='assigned' AND x->'kitchenQrReleased'='true'::jsonb AND x->>'status'='pronto') THEN RAISE EXCEPTION 'Preassigned ready scan not released'; END IF;
 BEGIN PERFORM public.claim_night_delivery_qr(other_token); EXCEPTION WHEN OTHERS THEN rejected:=SQLERRM LIKE '%outro motoboy%'; END;
 IF NOT rejected OR EXISTS(SELECT 1 FROM public.pdv_state,jsonb_array_elements(data->'orders') x WHERE x->>'id'='other' AND x->'kitchenQrReleased'='true'::jsonb) THEN RAISE EXCEPTION 'Wrong courier affected order'; END IF;
 FOR o IN SELECT value FROM jsonb_array_elements(public.read_pdv_cashier()->'orders') LOOP
  IF o->>'id'='scan' AND o->'kitchenQrReleased' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Cashier flag missing'; END IF;
 END LOOP;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.read_pdv_operator()->'orders') x WHERE x->>'id'='scan' AND x->'kitchenQrReleased'='true'::jsonb) THEN RAISE EXCEPTION 'Operator flag missing'; END IF;
 IF public.bulk_depart_ready_orders()<>1 THEN RAISE EXCEPTION 'Bulk departure count includes QR deliveries'; END IF;
 IF public.bulk_advance_pdv_cashier_orders('finish')<>3 THEN RAISE EXCEPTION 'Bulk finish count includes QR deliveries'; END IF;
 IF EXISTS(SELECT 1 FROM public.pdv_state,jsonb_array_elements(data->'orders') x WHERE x->>'id' IN ('scan','assigned') AND (x->>'status'<>'pronto' OR x->'payments' IS DISTINCT FROM base_order->'payments')) THEN RAISE EXCEPTION 'Hidden QR delivery was advanced or payments modified'; END IF;
 IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE id IN(scan_id,ready_id) AND (status<>'Pronto para entrega' OR departed_at IS NOT NULL)) THEN RAISE EXCEPTION 'Hidden delivery was departed'; END IF;
END $test$;
