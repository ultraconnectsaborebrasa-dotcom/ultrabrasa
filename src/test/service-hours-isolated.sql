-- Run ONLY on an isolated PostgreSQL with the kitchen schema and migration 0221 installed.
-- No production orders, queue jobs or messages are needed. Every fixture is rolled back.
BEGIN;
DO $$
DECLARE
 shift_id uuid; previous_shift uuid; original jsonb; result jsonb; expected text;
BEGIN
 IF public.kitchen_shift_period('2026-12-27 15:59:59-03') <> 'morning'
 OR public.kitchen_shift_period('2026-12-27 16:00-03') <> 'night' THEN
   RAISE EXCEPTION 'Turn boundary must be 16:00 in Bahia';
 END IF;
 IF NOT public.wa_service_return_window('2026-12-28 09:00-03','2026-12-27 22:30-03','2026-12-28 15:29:59-03')
 OR public.wa_service_return_window('2026-12-28 09:00-03','2026-12-27 22:30-03','2026-12-28 15:30-03') THEN
   RAISE EXCEPTION 'Morning return must end at 15:30';
 END IF;
 IF NOT public.wa_service_return_window('2026-12-28 18:00-03','2026-12-27 23:59-03','2026-12-28 23:29:59-03')
 OR public.wa_service_return_window('2026-12-28 18:00-03','2026-12-27 23:59-03','2026-12-28 23:30-03') THEN
   RAISE EXCEPTION 'Night return must end at 23:30';
 END IF;
 IF public.wa_service_return_window('2026-12-28 18:00-03','2026-12-27 22:30-03','2026-12-28 22:30-03') THEN
   RAISE EXCEPTION '24-hour window must remain exclusive';
 END IF;
 expected := public.kitchen_shift_period(statement_timestamp());
 INSERT INTO public.kitchen_shifts(code,opened_at,last_number)
 VALUES ('night',statement_timestamp()-interval '21 days',1555) RETURNING id INTO previous_shift;
 INSERT INTO public.kitchen_order_numbers(order_id,shift_id,sequence_number)
 VALUES ('__hours_old',previous_shift,1555);
 original := jsonb_build_object('stock',13,'orders',jsonb_build_array(jsonb_build_object(
   'id','__hours_old','number',17,'total',19.90,'payments',jsonb_build_array(jsonb_build_object('method','Pix','amount',19.90)),
   'kitchen',jsonb_build_object('shiftId',previous_shift,'shift','night','number',1555,'openedAt',floor(extract(epoch FROM (statement_timestamp()-interval '21 days'))*1000))
 )));
 INSERT INTO public.pdv_state(id,data) VALUES (1,original);
 SELECT data INTO original FROM public.pdv_state WHERE id=1;
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||'[{"id":"__hours_new_1","number":18}]'::jsonb) WHERE id=1;
 SELECT value INTO result FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='__hours_new_1';
 IF result->'kitchen'->>'shift'<>expected OR (result->'kitchen'->>'number')::int<>1
 OR result->'kitchen'->>'shiftId'=previous_shift::text THEN RAISE EXCEPTION 'Stale shift did not rotate to 01'; END IF;
 shift_id := (result->'kitchen'->>'shiftId')::uuid;
 IF (SELECT closed_at IS NULL FROM public.kitchen_shifts WHERE id=previous_shift) THEN RAISE EXCEPTION 'Old shift must close'; END IF;
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||'[{"id":"__hours_new_2","number":19}]'::jsonb) WHERE id=1;
 SELECT value INTO result FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='__hours_new_2';
 IF (result->'kitchen'->>'number')::int<>2 OR result->'kitchen'->>'shiftId'<>shift_id::text THEN RAISE EXCEPTION 'Same-period counter did not continue'; END IF;
 UPDATE public.kitchen_shifts SET code=CASE WHEN expected='night' THEN 'morning' ELSE 'night' END WHERE id=shift_id;
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||'[{"id":"__hours_new_3","number":20}]'::jsonb) WHERE id=1;
 SELECT value INTO result FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='__hours_new_3';
 IF result->'kitchen'->>'shift'<>expected OR (result->'kitchen'->>'number')::int<>1 THEN RAISE EXCEPTION 'Wrong-period shift did not rotate'; END IF;
 shift_id := (result->'kitchen'->>'shiftId')::uuid;
 UPDATE public.kitchen_shifts SET opened_at=opened_at-interval '1 day' WHERE id=shift_id;
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||'[{"id":"__hours_new_4","number":21}]'::jsonb) WHERE id=1;
 SELECT value INTO result FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='__hours_new_4';
 IF (result->'kitchen'->>'number')::int<>1 OR result->'kitchen'->>'shiftId'=shift_id::text THEN RAISE EXCEPTION 'New day did not rotate'; END IF;
 IF (SELECT value FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='__hours_old') IS DISTINCT FROM original->'orders'->0
 OR (SELECT data-'orders' FROM public.pdv_state WHERE id=1) IS DISTINCT FROM original-'orders' THEN RAISE EXCEPTION 'Existing order or stock changed'; END IF;
 IF (SELECT last_number FROM public.kitchen_shifts WHERE id=previous_shift)<>1555 THEN RAISE EXCEPTION 'Old counter changed'; END IF;
 IF has_function_privilege('anon','public.kitchen_shift_period(timestamptz)','EXECUTE')
 OR has_function_privilege('authenticated','public.wa_service_return_window(timestamptz,timestamptz,timestamptz)','EXECUTE') THEN RAISE EXCEPTION 'Private helper exposed'; END IF;
 RAISE NOTICE 'PASS: 16:00 boundary, stale shift, same-period sequence, period change, date change, old identities/payments/stock, 15:30/23:30 and strict 24h';
END $$;
ROLLBACK;