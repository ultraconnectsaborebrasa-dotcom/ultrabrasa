-- Isolated orders only; roll back every fixture and transition.
BEGIN;
DO $$
DECLARE actor uuid; manager uuid; driver uuid; rid uuid; d1 uuid; d2 uuid; d3 uuid; blocked boolean; actual text;
BEGIN
 SELECT c.user_id,c.id INTO actor,driver FROM public.delivery_couriers c JOIN public.user_roles u ON u.user_id=c.user_id AND u.role='courier' WHERE c.active LIMIT 1;
 SELECT user_id INTO manager FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL OR manager IS NULL THEN RAISE EXCEPTION 'Test needs existing courier and admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub',manager::text,true);
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(
 jsonb_build_object('id','receipt-answer-test-a','number',999961,'type','Balcão','status','entrega','createdAt',(extract(epoch FROM now())*1000)::bigint,'items','[{"productId":"receipt-test","name":"Teste","qty":1,"price":1}]'::jsonb,'payments','[]'::jsonb),
 jsonb_build_object('id','receipt-answer-test-b','number',999962,'type','Balcão','status','entrega','createdAt',(extract(epoch FROM now())*1000)::bigint,'items','[{"productId":"receipt-test","name":"Teste","qty":1,"price":1}]'::jsonb,'payments','[{"method":"Pix","amount":1}]'::jsonb,'paymentStatus','pago','paidAt',(extract(epoch FROM now())*1000)::bigint),
 jsonb_build_object('id','receipt-answer-test-c','number',999963,'type','Balcão','status','entrega','createdAt',(extract(epoch FROM now())*1000)::bigint,'items','[{"productId":"receipt-test","name":"Teste","qty":1,"price":1}]'::jsonb,'payments','[]'::jsonb))) WHERE id=1;
 INSERT INTO public.delivery_routes(name,courier_id,origin) VALUES('Teste resposta',driver,'Teste') RETURNING id INTO rid;
 INSERT INTO public.delivery_orders(order_id,status,route_id) VALUES('receipt-answer-test-a','Em rota',rid) RETURNING id INTO d1;
 INSERT INTO public.delivery_orders(order_id,status,route_id) VALUES('receipt-answer-test-b','Em rota',rid) RETURNING id INTO d2;
 INSERT INTO public.delivery_orders(order_id,status,route_id) VALUES('receipt-answer-test-c','Em rota',rid) RETURNING id INTO d3;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 blocked=false;
 BEGIN PERFORM public.update_delivery_status(d1,'Entregue'); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='Responda sobre o recebimento antes de finalizar a entrega'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Legacy individual completion bypassed answer'; END IF;
 blocked=false;
 BEGIN PERFORM public.finish_delivery_route(rid,'Entregue'); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='Responda sobre o recebimento antes de finalizar a entrega'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Bulk completion bypassed answer'; END IF;
 blocked=false;
 BEGIN PERFORM public.complete_courier_delivery(d1,NULL); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='Responda sobre o recebimento antes de finalizar a entrega'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Missing answer accepted'; END IF;
 blocked=false;
 BEGIN PERFORM public.complete_courier_delivery(d1,'payment_recorded'); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='Registre o recebimento antes de selecionar pagamento registrado'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unpaid order accepted as paid'; END IF;
 blocked=false;
 BEGIN PERFORM public.complete_courier_delivery(d3,'invalid'); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='Responda sobre o recebimento antes de finalizar a entrega'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unknown response accepted'; END IF;
 PERFORM public.complete_courier_delivery(d1,'not_received');
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d1 AND status='Entregue' AND receipt_answer='not_received' AND receipt_answered_by=actor) THEN RAISE EXCEPTION 'Answer not saved'; END IF;
 IF (SELECT jsonb_array_length(o->'payments') FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'id'='receipt-answer-test-a')<>0 THEN RAISE EXCEPTION 'Answer created payment'; END IF;
 blocked=false;
 BEGIN PERFORM public.complete_courier_delivery(d2,'not_received'); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='O pagamento já está registrado. Atualize e confira a resposta'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Stale unpaid response accepted'; END IF;
 PERFORM public.complete_courier_delivery(d2,'payment_recorded');
 IF (SELECT o->'payments' FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'id'='receipt-answer-test-b') IS DISTINCT FROM '[{"method":"Pix","amount":1}]'::jsonb THEN RAISE EXCEPTION 'Stored payment changed'; END IF;
 PERFORM public.complete_courier_delivery(d3,'customer_paid');
 IF NOT EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=d3 AND receipt_answer='customer_paid' AND status='Entregue' AND customer_paid_reported_at IS NOT NULL AND customer_paid_reported_by=actor) THEN RAISE EXCEPTION 'Completion failed to record customer claim'; END IF;
 IF (SELECT jsonb_array_length(o->'payments') FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'id'='receipt-answer-test-c')<>0 THEN RAISE EXCEPTION 'Customer claim created payment'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 blocked=false;
 BEGIN PERFORM public.complete_courier_delivery(d3,'not_received'); EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS actual=MESSAGE_TEXT; blocked=actual='Somente o entregador pode responder'; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unauthorized answer accepted'; END IF;
 RAISE NOTICE 'Receipt rules passed; no real orders changed';
END $$;
ROLLBACK;