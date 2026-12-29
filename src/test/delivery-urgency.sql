-- Disposable DB fixture only. Validate data isolation, permissions and the existing board projection.
BEGIN;
CREATE TEMP TABLE urgency_before AS SELECT to_jsonb(d)-'urgent_at'-'urgent_by' AS row_data FROM public.delivery_orders d WHERE id=public.ci_order(1);
CREATE TEMP TABLE urgency_pdv_before AS SELECT to_jsonb(s) AS row_data FROM public.pdv_state s WHERE id=1;
CREATE TEMP TABLE urgency_stock_before AS SELECT jsonb_agg(to_jsonb(s) ORDER BY courier_id) AS row_data FROM public.courier_marmita_stock s;
DO $$
DECLARE first_mark timestamptz; first_actor uuid; result jsonb; role_id text;
BEGIN
  -- Only the two staff roles may mark; courier, operator and unauthenticated fail.
  FOREACH role_id IN ARRAY ARRAY['00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000004',''] LOOP
    PERFORM set_config('request.jwt.claim.sub',role_id,true);
    BEGIN
      PERFORM public.set_delivery_urgency(public.ci_order(1),true);
      RAISE EXCEPTION 'Unauthorized urgency succeeded';
    EXCEPTION WHEN insufficient_privilege THEN NULL;
    END;
  END LOOP;
  IF has_function_privilege('anon','public.set_delivery_urgency(uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'anon execution allowed'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  PERFORM public.set_delivery_urgency(public.ci_order(1),true);
  SELECT urgent_at,urgent_by INTO first_mark,first_actor FROM public.delivery_orders WHERE id=public.ci_order(1);
  IF first_mark IS NULL OR first_actor IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Missing marking audit'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  PERFORM public.set_delivery_urgency(public.ci_order(1),true);
  IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=public.ci_order(1) AND (urgent_at IS DISTINCT FROM first_mark OR urgent_by IS DISTINCT FROM first_actor)) THEN RAISE EXCEPTION 'Idempotence failed'; END IF;
  SELECT public.read_delivery_board_scoped(true) INTO result;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'deliveries') d WHERE d->>'id'=public.ci_order(1)::text AND d->>'urgent_at' IS NOT NULL) THEN RAISE EXCEPTION 'Staff board missing urgency'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000004',true);
  SELECT public.read_delivery_board() INTO result;
  IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(result->'deliveries') d WHERE d->>'id'=public.ci_order(1)::text AND d->>'urgent_at' IS NOT NULL) THEN RAISE EXCEPTION 'Assigned courier missing urgency'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000005',true);
  SELECT public.read_delivery_board() INTO result;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(result->'deliveries') d WHERE d->>'id'=public.ci_order(1)::text) THEN RAISE EXCEPTION 'Unauthorized courier can see delivery'; END IF;
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
  PERFORM public.set_delivery_urgency(public.ci_order(1),false);
  IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=public.ci_order(1) AND (urgent_at IS NOT NULL OR urgent_by IS NOT NULL)) THEN RAISE EXCEPTION 'Clear failed'; END IF;
  IF EXISTS(SELECT 1 FROM public.delivery_orders d,urgency_before b WHERE d.id=public.ci_order(1) AND (to_jsonb(d)-'urgent_at'-'urgent_by') IS DISTINCT FROM b.row_data) THEN RAISE EXCEPTION 'Other delivery fields changed'; END IF;
  IF EXISTS(SELECT 1 FROM public.pdv_state s,urgency_pdv_before b WHERE s.id=1 AND to_jsonb(s) IS DISTINCT FROM b.row_data) THEN RAISE EXCEPTION 'PDV snapshot changed'; END IF;
  IF (SELECT jsonb_agg(to_jsonb(s) ORDER BY courier_id) FROM public.courier_marmita_stock s) IS DISTINCT FROM (SELECT row_data FROM urgency_stock_before) THEN RAISE EXCEPTION 'Stock changed'; END IF;
  BEGIN
    PERFORM public.set_delivery_urgency(public.ci_order(34),true);
    RAISE EXCEPTION 'Closed order urgency succeeded';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'A entrega não está mais aberta' THEN RAISE; END IF;
  END;
END $$;
ROLLBACK;
