SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
SELECT set_config('test.staff_role','admin',false);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.pdv_print_jobs)<>0 OR public.pdv_route_print('historical','kitchen',true,gen_random_uuid())->>'mode'<>'local' THEN RAISE EXCEPTION 'Remote not opt-in'; END IF;
 IF has_function_privilege('anon','public.pdv_claim_print(uuid)','EXECUTE') OR has_table_privilege('authenticated','public.pdv_print_station','SELECT') OR has_table_privilege('authenticated','public.pdv_print_jobs','SELECT') THEN RAISE EXCEPTION 'Private print data exposed'; END IF;
END $$;
SELECT public.pdv_pair_print_station('10000000-0000-0000-0000-000000000001','Notebook principal');
DO $$ BEGIN
 IF (SELECT count(*) FROM public.pdv_print_jobs)<>0 OR public.pdv_route_print('historical','kitchen',true,gen_random_uuid())->>'mode'<>'central' THEN RAISE EXCEPTION 'Historical order queued on activation'; END IF;
END $$;
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(public.test_print_order('historical','cozinha'),public.test_print_order('new','cozinha'))),revision=2 WHERE id=1;
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(public.test_print_order('historical','cozinha'),public.test_print_order('new','cozinha',2))),revision=3 WHERE id=1;
SELECT public.pdv_route_print('new','kitchen',true,gen_random_uuid());
SELECT public.pdv_route_print('new','kitchen',false,gen_random_uuid());
DO $$ DECLARE w jsonb; j jsonb; BEGIN
 IF (SELECT count(*) FROM public.pdv_print_jobs)<>1 THEN RAISE EXCEPTION 'Automatic/manual duplication'; END IF;
 w:=public.pdv_claim_print('10000000-0000-0000-0000-000000000002');
 IF w->>'active'<>'false' THEN RAISE EXCEPTION 'Unauthorized terminal claimed'; END IF;
 w:=public.pdv_claim_print('10000000-0000-0000-0000-000000000001');j:=w->'job';
 IF j->'order'->>'id'<>'new' OR j->'order'->'items'->0->>'qty'<>'2' THEN RAISE EXCEPTION 'Canonical order not read'; END IF;
 IF public.pdv_claim_print('10000000-0000-0000-0000-000000000001') ? 'job' THEN RAISE EXCEPTION 'Concurrent claim'; END IF;
END $$;
-- A lost terminal does not cause blind reprint.
UPDATE public.pdv_print_jobs SET lease_until=now()-interval '1 second' WHERE state='claimed';
DO $$ DECLARE w jsonb; BEGIN
 w:=public.pdv_claim_print('10000000-0000-0000-0000-000000000001');
 IF w ? 'job' OR NOT EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE state='needs_review') THEN RAISE EXCEPTION 'Ambiguous send was replayed'; END IF;
END $$;
SELECT public.pdv_resolve_print(id,'retry') FROM public.pdv_print_jobs WHERE state='needs_review';
DO $$ DECLARE w jsonb; j jsonb; BEGIN
 w:=public.pdv_claim_print('10000000-0000-0000-0000-000000000001');j:=w->'job';
 PERFORM public.pdv_finish_print('10000000-0000-0000-0000-000000000001',(j->>'id')::uuid,(j->>'lease')::uuid,'submitted');
 IF NOT EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE state='submitted' AND attempts=2) THEN RAISE EXCEPTION 'Retry/audit failed'; END IF;
END $$;
-- Ready-only transition and payment change never reprint the kitchen.
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(public.test_print_order('historical','cozinha'),public.test_print_order('new','pronto',2,true))),revision=4 WHERE id=1;
DO $$ BEGIN IF (SELECT count(*) FROM public.pdv_print_jobs)<>1 THEN RAISE EXCEPTION 'Stage/payment produced extra print'; END IF; END $$;
SELECT public.pdv_route_print('new','delivery',false,'20000000-0000-0000-0000-000000000001');
SELECT public.pdv_route_print('new','delivery',false,'20000000-0000-0000-0000-000000000001');
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(public.test_print_order('historical','cozinha'),public.test_print_order('new','cancelado',2),public.test_print_order('direct','retirado',1,true))),revision=5 WHERE id=1;
DO $$ DECLARE w jsonb;j jsonb; BEGIN
 IF (SELECT count(*) FROM public.pdv_print_jobs)<>3 THEN RAISE EXCEPTION 'Manual duplication or missing direct sale receipt'; END IF;
 w:=public.pdv_claim_print('10000000-0000-0000-0000-000000000001');
 IF w ? 'job' OR NOT EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE order_id='new' AND state='cancelled') THEN RAISE EXCEPTION 'Cancelled order printed'; END IF;
 w:=public.pdv_claim_print('10000000-0000-0000-0000-000000000001');j:=w->'job';
 IF j->>'target'<>'cashier' OR j->'order'->>'id'<>'direct' THEN RAISE EXCEPTION 'Direct sale receipt not routed'; END IF;
 PERFORM public.pdv_finish_print('10000000-0000-0000-0000-000000000001',(j->>'id')::uuid,(j->>'lease')::uuid,'submitted');
END $$;
SELECT set_config('test.staff_role','operator',false);
DO $$ BEGIN
 BEGIN PERFORM public.pdv_route_print('direct','cashier',false,gen_random_uuid());RAISE EXCEPTION 'Operator obtained closed sale';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Sem permissão%' THEN RAISE; END IF; END;
 BEGIN PERFORM public.pdv_claim_print('10000000-0000-0000-0000-000000000001');RAISE EXCEPTION 'Operator consumed central jobs';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Sem permissão%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('test.staff_role','admin',false);
SELECT public.pdv_disable_print_station();
DO $$ BEGIN IF public.pdv_route_print('direct','cashier',false,gen_random_uuid())->>'mode'<>'local' THEN RAISE EXCEPTION 'Local mode not restored'; END IF; END $$;
