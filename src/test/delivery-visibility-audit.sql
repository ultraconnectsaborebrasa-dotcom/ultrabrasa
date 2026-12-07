-- Isolated fixtures; always roll back, never edit actual deliveries.
BEGIN;
DO $$
DECLARE did uuid; rid uuid; n integer;
BEGIN
 INSERT INTO public.delivery_routes(name,origin) VALUES('Teste auditoria','Teste') RETURNING id INTO rid;
 INSERT INTO public.delivery_orders(order_id,status,route_id) VALUES('audit-test-'||gen_random_uuid(),'Em rota',rid) RETURNING id INTO did;
 UPDATE public.delivery_orders SET status='Em rota' WHERE id=did;
 SELECT count(*) INTO n FROM public.delivery_operational_events WHERE delivery_id=did AND event='delivery_visibility_changed';
 IF n<>0 THEN RAISE EXCEPTION 'Unchanged status generated audit'; END IF;
 UPDATE public.delivery_orders SET status='Entregue',delivered_at=now() WHERE id=did;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_operational_events WHERE delivery_id=did AND event='delivery_visibility_changed' AND details->>'previous_status'='Em rota' AND details->>'new_status'='Entregue' AND details->>'origin'='system') THEN RAISE EXCEPTION 'Completion missing audit'; END IF;
 INSERT INTO public.delivery_orders(order_id,status,route_id) VALUES('audit-test-'||gen_random_uuid(),'Em rota',rid) RETURNING id INTO did;
 UPDATE public.delivery_orders SET route_id=NULL WHERE id=did;
 IF NOT EXISTS(SELECT 1 FROM public.delivery_operational_events WHERE delivery_id=did AND event='delivery_visibility_changed' AND details->>'previous_route_id'=rid::text AND details->'new_route_id'='null'::jsonb) THEN RAISE EXCEPTION 'Route removal missing audit'; END IF;
END $$;
ROLLBACK;