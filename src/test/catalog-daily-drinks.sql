-- Runs the current checkout at 11:00 Bahia in a temporary clone; all writes roll back.
DO $$
DECLARE d text; r jsonb; cart jsonb; base jsonb; msg text; blocked boolean; drink text; expected numeric;
BEGIN
 BEGIN
  d:=pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
  d:=replace(d,'public.catalog_place_order(','pg_temp.catalog_drink_test(');
  d:=replace(d,'now()','timestamptz ''2026-12-19 14:00:00+00''');
  d:=replace(d,'nextval(''public.catalog_order_code_seq'')','999999999');
  EXECUTE d;
  UPDATE public.whatsapp_settings SET business=jsonb_set(business,'{stockExhausted}','false') WHERE id=1;
  UPDATE public.catalog_settings SET config=jsonb_set(config,'{dailyOffer,active}','true') WHERE id=1;
  base=jsonb_build_object('channel','daily-menu','customer','Teste bebida','phone','5573000000099','type','Retirada','payment','Pix');
  cart='[{"productId":"product-marmita-completa","qty":1,"quotedPrice":0.01}]';
  r=pg_temp.catalog_drink_test(gen_random_uuid(),base||jsonb_build_object('items',cart));
  IF (r->>'total')::numeric<>19.90 THEN RAISE EXCEPTION 'Daily-only total incorrect: %',r; END IF;
  -- Separate nested transactions avoid pending-order conflicts and leave no records.
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='daily-only passed';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 FOREACH drink IN ARRAY ARRAY['product-coca-cola-350-ml','product-coca-cola-1-l'] LOOP
  BEGIN
   EXECUTE d;
   UPDATE public.whatsapp_settings SET business=jsonb_set(business,'{stockExhausted}','false') WHERE id=1;
   UPDATE public.catalog_settings SET config=jsonb_set(config,'{dailyOffer,active}','true') WHERE id=1;
   expected=CASE WHEN drink='product-coca-cola-350-ml' THEN 25.90 ELSE 31.90 END;
   r=pg_temp.catalog_drink_test(gen_random_uuid(),base||jsonb_build_object('items',cart||jsonb_build_object('productId',drink,'qty',1,'quotedPrice',0.01)));
   IF (r->>'total')::numeric<>expected OR jsonb_array_length(r->'items')<>2 THEN RAISE EXCEPTION 'Drink checkout incorrect: %',r; END IF;
   RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='drink passed';
  EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
  END;
 END LOOP;
 BEGIN
  EXECUTE d;
  UPDATE public.whatsapp_settings SET business=jsonb_set(business,'{stockExhausted}','false') WHERE id=1;
  UPDATE public.catalog_settings SET config=jsonb_set(config,'{dailyOffer,active}','true') WHERE id=1;
  blocked=false;
  BEGIN PERFORM pg_temp.catalog_drink_test(gen_random_uuid(),base||jsonb_build_object('items',jsonb_build_array(jsonb_build_object('productId','product-coca-cola-350-ml','qty',1))));
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT; blocked=msg='Inclua a marmita da oferta no pedido'; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Drink-only accepted: %',msg; END IF;
  blocked=false;
  BEGIN PERFORM pg_temp.catalog_drink_test(gen_random_uuid(),base||jsonb_build_object('items',cart||jsonb_build_object('productId','n73lxzts','qty',1)));
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT; blocked=msg='Item não pertence à oferta do dia'; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Burger accepted: %',msg; END IF;
  blocked=false;
  BEGIN PERFORM pg_temp.catalog_drink_test(gen_random_uuid(),base||jsonb_build_object('items',cart||jsonb_build_object('productId','d57a2685-8ad5-4cd8-9041-0d86b85406d7','qty',1)));
  EXCEPTION WHEN OTHERS THEN GET STACKED DIAGNOSTICS msg=MESSAGE_TEXT; blocked=msg LIKE 'Item indisponível:%'; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Out-of-stock accepted: %',msg; END IF;
  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='guards passed';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 RAISE NOTICE 'TEST_OK: daily-only, can 25.90, liter 31.90, real prices, drink-only, burger and stock guards; all writes rolled back';
END $$;
