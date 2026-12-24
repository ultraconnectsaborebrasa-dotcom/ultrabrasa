-- Roll back fixtures and all effects through the final exception.
DO $test$
DECLARE actor uuid; c uuid=gen_random_uuid(); other_c uuid=gen_random_uuid(); token uuid; d uuid; saved jsonb; original jsonb; result jsonb; rejected boolean;
BEGIN
 SELECT r.user_id INTO actor FROM public.user_roles r WHERE r.role='admin' AND NOT EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.user_id=r.user_id) LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test requires admin without courier link'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO public.delivery_couriers(id,name,user_id) VALUES(c,'QR fixture',actor),(other_c,'QR fixture other',NULL);
 INSERT INTO public.user_roles(user_id,role) VALUES(actor,'courier') ON CONFLICT DO NOTHING;
 original=jsonb_build_object('id','verify-night-qr','number',999997,'type','Delivery','status','cozinha','customer','QR fixture','customerPhone','','createdAt',floor(extract(epoch FROM (((now() AT TIME ZONE 'America/Bahia')::date+time '18:00') AT TIME ZONE 'America/Bahia'))*1000),'items','[{"uid":"qr-item","productId":"qr-product","name":"Lanche fixture","price":20,"qty":1}]'::jsonb,'payments','[]'::jsonb,'delivery','{"address":{"street":"Rua teste","number":"1","neighborhood":"Centro","city":"Eunápolis","state":"BA"},"paymentMethod":"Pix","cashFor":""}'::jsonb);
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||jsonb_build_array(original)),revision=revision+1 WHERE id=1;
 SELECT id INTO d FROM public.delivery_orders WHERE order_id='verify-night-qr';
 token=substring(public.issue_night_delivery_qr('verify-night-qr') FROM 8)::uuid;
 IF token IS NULL THEN RAISE EXCEPTION 'Missing code'; END IF;
 IF public.issue_night_delivery_qr('verify-night-qr')<>'UBDEL1:'||token THEN RAISE EXCEPTION 'Reprint changed code'; END IF;
 rejected=false;
 BEGIN PERFORM public.claim_night_delivery_qr(token); EXCEPTION WHEN OTHERS THEN rejected=SQLERRM LIKE '%ponto%'; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Missing clock-in guard'; END IF;
 INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end) VALUES(c,actor,(now() AT TIME ZONE 'America/Bahia')::date,'night','18:00','22:00');
 result=public.claim_night_delivery_qr(token);
 SELECT o INTO saved FROM public.pdv_state,jsonb_array_elements(data->'orders') o WHERE o->>'id'='verify-night-qr';
 IF saved->>'status'<>'pronto' OR saved->'payments' IS DISTINCT FROM original->'payments' OR saved->'items' IS DISTINCT FROM original->'items' THEN RAISE EXCEPTION 'Stage/payment/items mismatch'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders dd JOIN public.delivery_routes r ON r.id=dd.route_id WHERE dd.id=d AND dd.status='Pronto para entrega' AND r.courier_id=c) THEN RAISE EXCEPTION 'Assignment missing'; END IF;
 result=public.claim_night_delivery_qr(token);
 IF result->>'alreadyAssigned'<>'true' THEN RAISE EXCEPTION 'Repeated scan not idempotent'; END IF;
 UPDATE public.delivery_routes SET courier_id=other_c WHERE id=(SELECT route_id FROM public.delivery_orders WHERE id=d);
 rejected=false;
 BEGIN PERFORM public.claim_night_delivery_qr(token); EXCEPTION WHEN OTHERS THEN rejected=SQLERRM LIKE '%outro motoboy%'; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Other courier guard missing'; END IF;
 UPDATE public.delivery_orders SET created_at=now()-interval '2 days' WHERE id=d;
 rejected=false;
 BEGIN PERFORM public.claim_night_delivery_qr(token); EXCEPTION WHEN OTHERS THEN rejected=SQLERRM LIKE '%noite de hoje%'; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Old QR accepted'; END IF;
 PERFORM set_config('request.jwt.claim.sub','',true);
 rejected=false;
 BEGIN PERFORM public.claim_night_delivery_qr(token); EXCEPTION WHEN OTHERS THEN rejected=SQLERRM LIKE '%conta de entregador%'; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Unauthenticated QR accepted'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='QR tests passed: clock-in, readiness, assignment, payments, reprint, repetition, other courier, old code and anonymous';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '%',SQLERRM;
END $test$;

DO $test$
DECLARE actor uuid; c uuid=gen_random_uuid(); d uuid; rid uuid=gen_random_uuid(); token uuid; result jsonb; o jsonb;
BEGIN
 SELECT r.user_id INTO actor FROM public.user_roles r WHERE r.role='admin' AND NOT EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.user_id=r.user_id) LIMIT 1;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO public.delivery_couriers(id,name,user_id) VALUES(c,'QR assigned fixture',actor);
 INSERT INTO public.user_roles(user_id,role) VALUES(actor,'courier') ON CONFLICT DO NOTHING;
 INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end) VALUES(c,actor,(now() AT TIME ZONE 'America/Bahia')::date,'night','18:00','22:00');
 o=jsonb_build_object('id','verify-qr-assigned','number',999996,'type','Delivery','status','cozinha','customer','Fixture','createdAt',floor(extract(epoch FROM (((now() AT TIME ZONE 'America/Bahia')::date+time '18:00') AT TIME ZONE 'America/Bahia'))*1000),'items','[]'::jsonb,'payments','[]'::jsonb,'delivery','{"address":{"street":"Rua teste","number":"1","neighborhood":"Centro"},"paymentMethod":"Pix","cashFor":""}'::jsonb);
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||jsonb_build_array(o)),revision=revision+1 WHERE id=1;
 SELECT id INTO d FROM public.delivery_orders WHERE order_id='verify-qr-assigned';
 token=substring(public.issue_night_delivery_qr('verify-qr-assigned') FROM 8)::uuid;
 INSERT INTO public.delivery_routes(id,name,courier_id,created_by) VALUES(rid,'QR fixture',c,actor);
 UPDATE public.delivery_orders SET route_id=rid,assigned_courier_id=c WHERE id=d;
 result=public.claim_night_delivery_qr(token);
 IF NOT EXISTS(SELECT 1 FROM public.pdv_state,jsonb_array_elements(data->'orders') x WHERE x->>'id'='verify-qr-assigned' AND x->>'status'='pronto' AND x->'payments'='[]'::jsonb) THEN RAISE EXCEPTION 'Assigned readiness failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d AND status='Pronto para entrega' AND route_id=rid) THEN RAISE EXCEPTION 'Assignment changed'; END IF;
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(SELECT jsonb_agg(CASE WHEN x->>'id'='verify-qr-assigned' THEN x||'{"status":"entrega"}'::jsonb ELSE x END) FROM jsonb_array_elements(data->'orders') x)),revision=revision+1 WHERE id=1;
 UPDATE public.delivery_orders SET status='Em rota' WHERE id=d;
 result=public.claim_night_delivery_qr(token);
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d AND status='Em rota') THEN RAISE EXCEPTION 'Scan reopened departed delivery'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Assigned readiness and departed rescan passed';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE '%',SQLERRM;
END $test$;
