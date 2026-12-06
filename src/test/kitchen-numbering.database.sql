-- Run with psql -v ON_ERROR_STOP=1 -f src/test/kitchen-numbering.database.sql.
-- All test shifts and orders are rolled back; no production records are retained.
BEGIN;
SET LOCAL statement_timeout='30s';
DO $$
DECLARE actor uuid; original jsonb; baseline jsonb; morning uuid; night uuid; next_shift uuid; active uuid; target jsonb; n integer; i integer; before_revision integer;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Admin de teste indisponível'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 SELECT data,revision INTO original,before_revision FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT id INTO active FROM public.kitchen_shifts WHERE closed_at IS NULL;
 morning=(public.open_kitchen_shift('morning',active)->>'id')::uuid;
 FOR i IN 1..3 LOOP
  UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(jsonb_build_object('id','__kitchen_test_m_'||i,'number',200000000+i,'type','Balcão','customer','Teste transacional','items',jsonb_build_array(jsonb_build_object('uid','test','productId','test','name','Marmita do Dia','qty',1,'price',19.90,'note','')),'note','','discount',0,'fee',0,'serviceFee',false,'payments','[]'::jsonb,'status','cozinha','createdAt',floor(extract(epoch FROM clock_timestamp())*1000),'sellerId',actor,'sellerName','Teste','source','desktop')),true) WHERE id=1;
  SELECT value INTO target FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE id=1 AND value->>'id'='__kitchen_test_m_'||i;
  IF (target->'kitchen'->>'number')::int<>i OR target->'kitchen'->>'shiftId'<>morning::text THEN RAISE EXCEPTION 'Falha manhã 01–03'; END IF;
 END LOOP;
 SELECT data INTO baseline FROM public.pdv_state WHERE id=1;
 -- Reopening a terminal is only a read; unrelated updates never reset counters.
 UPDATE public.pdv_state SET data=data,revision=revision+1 WHERE id=1;
 SELECT last_number INTO n FROM public.kitchen_shifts WHERE id=morning;
 IF n<>3 THEN RAISE EXCEPTION 'Sequência não continuou ao recarregar'; END IF;
 -- Editing/status/foreign terminal spoofing cannot replace the kitchen identity.
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'='__kitchen_test_m_1' THEN value||jsonb_build_object('note','Sem cebola','status','pronto','kitchen',jsonb_build_object('number',999,'shiftId',gen_random_uuid())) ELSE value END ORDER BY ordinality) FROM jsonb_array_elements(data->'orders') WITH ORDINALITY)) WHERE id=1;
 SELECT value INTO target FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE id=1 AND value->>'id'='__kitchen_test_m_1';
 IF target->'kitchen' IS DISTINCT FROM (SELECT value->'kitchen' FROM jsonb_array_elements(baseline->'orders') WHERE value->>'id'='__kitchen_test_m_1') THEN RAISE EXCEPTION 'Edição alterou identificação'; END IF;
 night=(public.open_kitchen_shift('night',morning)->>'id')::uuid;
 FOR i IN 1..3 LOOP
  UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(target||jsonb_build_object('id','__kitchen_test_n_'||i,'number',200000100+i,'status','cozinha','items',jsonb_build_array(jsonb_build_object('uid','test','productId','test','name','Hambúrguer','qty',1,'price',20,'note',''))))) WHERE id=1;
  SELECT value INTO target FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WHERE id=1 AND value->>'id'='__kitchen_test_n_'||i;
  IF (target->'kitchen'->>'number')::int<>i OR target->'kitchen'->>'shiftId'<>night::text THEN RAISE EXCEPTION 'Falha noite 01–03'; END IF;
 END LOOP;
 IF (SELECT last_number FROM public.kitchen_shifts WHERE id=morning)<>3 THEN RAISE EXCEPTION 'Histórico manhã alterado'; END IF;
 next_shift=(public.open_kitchen_shift('morning',night)->>'id')::uuid;
 IF (SELECT last_number FROM public.kitchen_shifts WHERE id=next_shift)<>0 THEN RAISE EXCEPTION 'Novo turno não inicia em 01'; END IF;
 IF (SELECT jsonb_agg(value ORDER BY ordinality) FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') WITH ORDINALITY WHERE id=1 AND value->>'id' NOT LIKE '__kitchen_test_%') IS DISTINCT FROM original->'orders' THEN RAISE EXCEPTION 'Pedidos existentes alterados'; END IF;
 IF (SELECT data-'orders' FROM public.pdv_state WHERE id=1) IS DISTINCT FROM original-'orders' THEN RAISE EXCEPTION 'Valores/estoque/caixa alterados'; END IF;
 BEGIN
  INSERT INTO public.kitchen_order_numbers(order_id,shift_id,sequence_number) VALUES('__kitchen_test_duplicate',morning,1);
  RAISE EXCEPTION 'Duplicidade permitida';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 PERFORM set_config('request.jwt.claim.sub','',true);
 BEGIN
  PERFORM public.open_kitchen_shift('night',next_shift);
  RAISE EXCEPTION 'Abertura anônima permitida';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Sem permissão para abrir turno' THEN RAISE; END IF;
 END;
 RAISE NOTICE 'PASS: manhã/noite 01–03, reabertura, edição/status/identidade, novo turno, histórico, dados comerciais, duplicidade e autorização';
END $$;
ROLLBACK;