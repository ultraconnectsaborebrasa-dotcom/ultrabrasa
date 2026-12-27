DO $$ BEGIN
 IF has_function_privilege('anon','public.read_delivery_board_scoped(boolean)','EXECUTE')
 OR has_function_privilege('anon','public.read_delivery_board()','EXECUTE')
 OR NOT has_function_privilege('authenticated','public.read_delivery_board_scoped(boolean)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.read_delivery_board_scoped(boolean)','EXECUTE')
 OR has_function_privilege('authenticated','public.delivery_marmita_quantity(text)','EXECUTE')
 OR NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid='public.read_delivery_board_scoped(boolean)'::regprocedure AND prosecdef AND provolatile='v' AND proconfig=ARRAY['search_path=public'])
 THEN RAISE EXCEPTION 'Permissions or function attributes changed'; END IF;
END $$;
SET ROLE authenticated;
DO $$ DECLARE ref record; actual jsonb; start_at timestamptz; c jsonb; BEGIN
 FOR ref IN SELECT * FROM public.ci_board_reference LOOP
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-'||lpad(ref.actor::text,12,'0'),false);
  actual:=public.ci_normalize_board(public.read_delivery_board_scoped(ref.active_only));
  IF actual IS DISTINCT FROM ref.board THEN RAISE EXCEPTION 'Output changed for actor %, active_only %',ref.actor,ref.active_only; END IF;
  IF ref.active_only IS false AND public.ci_normalize_board(public.read_delivery_board()) IS DISTINCT FROM ref.board THEN
   RAISE EXCEPTION 'Legacy wrapper changed for actor %',ref.actor;
  END IF;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
 actual:=public.read_delivery_board_scoped(true);
 SELECT x INTO c FROM jsonb_array_elements(actual->'couriers') x WHERE x->>'id'=public.ci_driver(4)::text;
 IF (c->>'reserved_quantity')::integer IS DISTINCT FROM 3 OR c->'available_quantity' IS DISTINCT FROM 'null'::jsonb THEN
  RAISE EXCEPTION 'Direct assignment with no stock changed: %',c;
 END IF;
 SELECT x INTO c FROM jsonb_array_elements(actual->'couriers') x WHERE x->>'id'=public.ci_driver(5)::text;
 IF (c->>'reserved_quantity')::integer IS DISTINCT FROM 0 OR (c->>'available_quantity')::integer IS DISTINCT FROM 20 THEN
  RAISE EXCEPTION 'Zero reservations did not preserve stock';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(actual->'deliveries') x WHERE x->>'order_id'='o1001')
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(actual->'deliveries') x WHERE x->>'order_id'='o1000')
 THEN RAISE EXCEPTION 'Active/history scope changed'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',false);
 actual:=public.read_delivery_board_scoped(false);
 IF jsonb_array_length(actual->'couriers')<>1 OR actual->'couriers'->0->>'id' IS DISTINCT FROM public.ci_driver(1)::text
 OR EXISTS(SELECT 1 FROM jsonb_array_elements(actual->'deliveries') x WHERE x->>'courier_id' IS DISTINCT FROM public.ci_driver(1)::text)
 THEN RAISE EXCEPTION 'Courier access leaked'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(actual->'deliveries') x WHERE x->>'status' IN ('Entregue','Cancelado') AND (x?'cash_for' OR x?'payment_method' OR x->'total' IS DISTINCT FROM 'null'::jsonb))
 THEN RAISE EXCEPTION 'Historical payment fields leaked'; END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000099',false);
 BEGIN PERFORM public.read_delivery_board_scoped(true); RAISE EXCEPTION 'Unauthorized actor unexpectedly succeeded';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Sem permissão' THEN RAISE; END IF; END;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
 start_at:=clock_timestamp();
 FOR i IN 1..5 LOOP PERFORM public.read_delivery_board_scoped(true); END LOOP;
 INSERT INTO public.ci_board_timing VALUES('optimized_5_reads',extract(epoch from clock_timestamp()-start_at)*1000);
END $$;
RESET ROLE;
SELECT count(*) AS equivalent_responses FROM public.ci_board_reference;
SELECT label,round(elapsed_ms,2) AS elapsed_ms FROM public.ci_board_timing ORDER BY label;
