DO $test$
DECLARE result jsonb; saved jsonb; products jsonb; order_row jsonb; req jsonb;
BEGIN
 SELECT data->'products' INTO products FROM public.pdv_state WHERE id=1;
 IF NOT public.pdv_marmita_ready_order('[{"productId":"m"},{"productId":"m2"},{"productId":"c"},{"productId":"g"},{"productId":"r"}]',products) THEN RAISE EXCEPTION 'marmitas and refrigerantes must be ready'; END IF;
 IF public.pdv_marmita_ready_order('[{"productId":"m"},{"productId":"h"}]',products)
 OR public.pdv_marmita_ready_order('[{"productId":"m"},{"productId":"s"}]',products)
 OR public.pdv_marmita_ready_order('[{"productId":"m"},{"productId":"unknown"}]',products)
 OR public.pdv_marmita_ready_order('[{"productId":"c"}]',products)
 OR public.pdv_marmita_ready_order('[]',products) THEN RAISE EXCEPTION 'unexpected ready order'; END IF;

 req:='{"id":"marmita-refri","type":"Delivery","source":"catalog","note":"Sem cebola","items":[{"productId":"m","qty":2,"note":"Sem salada"},{"productId":"c","qty":1}]}';
 result:=public.submit_pdv_operator(req);
 IF result->>'status' IS DISTINCT FROM 'pronto' THEN RAISE EXCEPTION 'marmita com refrigerante e observação não ficou pronta: %',result; END IF;
 -- Idempotent existing submission does not decrement inventory again.
 PERFORM public.submit_pdv_operator(req);
 SELECT data INTO saved FROM public.pdv_state WHERE id=1;
 SELECT value INTO order_row FROM jsonb_array_elements(saved->'orders') WHERE value->>'id'='marmita-refri';
 IF order_row->>'note' IS DISTINCT FROM 'Sem cebola' OR order_row->'items'->0->>'note' IS DISTINCT FROM 'Sem salada'
 OR order_row->'items'->1->>'name' IS DISTINCT FROM 'Coca-Cola 350 ml'
 OR order_row->'payments' IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'notes, refrigerant or payments changed'; END IF;
 IF (SELECT value->>'stock' FROM jsonb_array_elements(saved->'products') WHERE value->>'id'='m') IS DISTINCT FROM '8'
 OR (SELECT value->>'stock' FROM jsonb_array_elements(saved->'products') WHERE value->>'id'='c') IS DISTINCT FROM '9' THEN RAISE EXCEPTION 'stock changed incorrectly'; END IF;

 PERFORM public.add_pdv_cashier_items('marmita-refri','[{"productId":"g","qty":2}]');
 SELECT value INTO order_row FROM public.pdv_state, LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='marmita-refri';
 IF order_row->>'status' IS DISTINCT FROM 'pronto' OR jsonb_array_length(order_row->'items')<>3 THEN RAISE EXCEPTION 'addition must preserve ready and items'; END IF;
 PERFORM public.add_pdv_cashier_items('marmita-refri','[{"productId":"h","qty":1}]');
 SELECT value INTO order_row FROM public.pdv_state, LATERAL jsonb_array_elements(data->'orders') WHERE value->>'id'='marmita-refri';
 IF order_row->>'status' IS DISTINCT FROM 'cozinha' THEN RAISE EXCEPTION 'hamburger still requires preparation'; END IF;

 result:=public.submit_pdv_operator('{"id":"marmita-nota","type":"Retirada","note":"Sem feijão","items":[{"productId":"m2","qty":1}]}');
 IF result->>'status' IS DISTINCT FROM 'pronto' THEN RAISE EXCEPTION 'marmita com observação needs no kitchen'; END IF;
 result:=public.submit_pdv_operator('{"id":"misto","type":"Retirada","items":[{"productId":"m","qty":1},{"productId":"h","qty":1}]}');
 IF result->>'status' IS DISTINCT FROM 'cozinha' THEN RAISE EXCEPTION 'mixed order must require kitchen'; END IF;
END $test$;
