-- Replace :test_admin and :test_staff with newly created test account UUIDs.
-- Only test fixtures are created; the transaction always rolls back.
BEGIN;
SET LOCAL statement_timeout = '30s';
DO $$
DECLARE actor uuid := ':test_admin'; target uuid := ':test_staff';
 original jsonb; test_id text := '__staff_purge_' || gen_random_uuid();
 preview jsonb; purged jsonb; delivery uuid;
BEGIN
 PERFORM set_config('request.jwt.claim.sub', actor::text, true);
 SELECT data INTO original FROM public.pdv_state WHERE id=1 FOR UPDATE;
 UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(jsonb_build_object(
  'id',test_id,'number',200000001,'type','Balcão','customer','Teste exclusão',
  'items','[]'::jsonb,'note','','discount',0,'fee',0,'payments','[]'::jsonb,
  'status','aberta','createdAt',floor(extract(epoch FROM clock_timestamp())*1000),
  'sellerId',target,'sellerName','Teste','source','desktop'))) WHERE id=1;
 INSERT INTO public.delivery_orders(order_id,status) VALUES(test_id,'Em rota') RETURNING id INTO delivery;
 preview=public.purge_person_history('staff',target);
 IF preview->>'blocked'<>'false' OR preview->>'active_work'<>'true' OR (preview->>'orders')::int<>1 OR (preview->>'deliveries')::int<>1 THEN
  RAISE EXCEPTION 'Staff with active work not eligible or preview inaccurate';
 END IF;
 BEGIN
  PERFORM public.purge_person_history('staff',target,true,'');
  RAISE EXCEPTION 'Missing confirmation accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Digite EXCLUIR para confirmar' THEN RAISE; END IF;
 END;
 BEGIN
  PERFORM public.purge_person_history('staff',actor,true,'EXCLUIR');
  RAISE EXCEPTION 'Admin deletion accepted';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM<>'Conta administradora protegida' THEN RAISE; END IF;
 END;
 purged=public.purge_person_history('staff',target,true,'EXCLUIR');
 IF EXISTS(SELECT 1 FROM public.delivery_orders WHERE id=delivery) OR
 EXISTS(SELECT 1 FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(data->'orders') o WHERE id=1 AND o->>'id'=test_id) OR
 EXISTS(SELECT 1 FROM public.kitchen_order_numbers WHERE order_id=test_id) OR
 NOT EXISTS(SELECT 1 FROM public.pdv_deleted_order_ids WHERE order_id=test_id) OR
 NOT EXISTS(SELECT 1 FROM public.person_purge_cleanup WHERE id=(purged->>'cleanup_id')::uuid) THEN
  RAISE EXCEPTION 'Deletion incomplete or stale-terminal protection missing';
 END IF;
 IF (SELECT data FROM public.pdv_state WHERE id=1) IS DISTINCT FROM original THEN
  RAISE EXCEPTION 'Unrelated PDV data changed';
 END IF;
END $$;
ROLLBACK;