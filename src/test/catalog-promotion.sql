-- Executed after fixture and migration. Synthetic rows only.
DO $$
BEGIN
 IF has_function_privilege('anon','public.set_catalog_product_promotion(text,numeric,numeric,numeric)','execute') OR has_function_privilege('anon','public.set_delivery_courier_color(uuid,text)','execute') THEN RAISE EXCEPTION 'Anonymous write allowed'; END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $$ BEGIN
 BEGIN
  PERFORM public.set_catalog_product_promotion('m',25,NULL,19.9);
  RAISE EXCEPTION 'unauthorized write accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Somente administrador' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.set_delivery_courier_color('10000000-0000-0000-0000-000000000001','#123456');
  RAISE EXCEPTION 'unauthorized color accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Somente administrador' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
SELECT public.set_catalog_product_promotion('m',25,NULL,19.9);
SELECT public.set_delivery_courier_color('10000000-0000-0000-0000-000000000001','#123ABC');
RESET ROLE;
DO $$ DECLARE s jsonb; cat jsonb; p jsonb; BEGIN
 SELECT data INTO s FROM public.pdv_state WHERE id=1;
 SELECT public.read_public_catalog() INTO cat;
 SELECT value INTO p FROM jsonb_array_elements(cat->'products') WHERE value->>'id'='m';
 IF (s->'products'->0->>'price')::numeric<>19.9 OR (s->'products'->0->>'stock')::int<>8 OR (s->'products'->1->>'price')::numeric<>60 OR (s->'orders'->0->'payments'->0->>'amount')::numeric<>25 OR (s->'orders'->0->'items'->0->>'price')::numeric<>25 OR (s->'cash'->>'closed')::boolean IS DISTINCT FROM true THEN RAISE EXCEPTION 'Snapshot isolation failed'; END IF;
 IF (p->>'price')::numeric IS DISTINCT FROM 19.9 OR (p->>'regularPrice')::numeric IS DISTINCT FROM 25 OR (cat->'dailyOffer'->>'regularPrice')::numeric IS DISTINCT FROM 25 OR p->>'description'<>'Descrição anterior' THEN RAISE EXCEPTION 'Public projection failed'; END IF;
 IF (SELECT map_color FROM public.delivery_couriers WHERE name='Entregador A') IS DISTINCT FROM '#123abc' OR (SELECT map_color FROM public.delivery_couriers WHERE name='Entregador B') IS NOT NULL THEN RAISE EXCEPTION 'Courier isolation failed'; END IF;
 IF (SELECT revision FROM public.pdv_state WHERE id=1)<>11 THEN RAISE EXCEPTION 'Revision failed'; END IF;
END $$;
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN
  PERFORM public.set_catalog_product_promotion('m',25,NULL,18);
  RAISE EXCEPTION 'Stale price accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Preço alterado%' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.set_catalog_product_promotion('m',19.9,25,25);
  RAISE EXCEPTION 'Invalid promotion accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'O preço promocional%' THEN RAISE; END IF; END;
 BEGIN
  PERFORM public.set_delivery_courier_color('10000000-0000-0000-0000-000000000001','malicious');
  RAISE EXCEPTION 'Invalid color accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM <> 'Cor inválida' THEN RAISE; END IF; END;
END $$;
SELECT public.set_catalog_product_promotion('m',19.9,25,18);
SELECT public.set_catalog_product_promotion('m',18,25,NULL);
SELECT public.set_delivery_courier_color('10000000-0000-0000-0000-000000000001',NULL);
RESET ROLE;
DO $$ BEGIN
 IF (SELECT (data->'products'->0->>'price')::numeric FROM public.pdv_state WHERE id=1) IS DISTINCT FROM 25 OR (SELECT regular_price FROM public.catalog_products WHERE product_id='m') IS NOT NULL OR (SELECT map_color FROM public.delivery_couriers WHERE name='Entregador A') IS NOT NULL THEN RAISE EXCEPTION 'Restore failed'; END IF;
END $$;
SELECT public.set_catalog_product_promotion('m',25,NULL,19.9);
-- Simulates an independent admin edit to the canonical price. It must end the promotion without restoring 25.
UPDATE public.pdv_state SET data=jsonb_set(data,'{products,0,price}','21'),revision=revision+1 WHERE id=1;
DO $$ BEGIN
 IF (SELECT regular_price FROM public.catalog_products WHERE product_id='m') IS NOT NULL OR (SELECT (data->'products'->0->>'price')::numeric FROM public.pdv_state WHERE id=1) IS DISTINCT FROM 21 THEN RAISE EXCEPTION 'Stale promotion cleanup failed'; END IF;
 IF (SELECT (public.read_public_catalog()->'dailyOffer'->>'regularPrice')) IS NOT NULL THEN RAISE EXCEPTION 'Stale public promotion'; END IF;
END $$;
