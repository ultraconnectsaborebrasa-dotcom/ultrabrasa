CREATE OR REPLACE FUNCTION public.catalog_daily_drink_allowed(p jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(lower(btrim(p->>'category'))='bebidas'
 AND (p->>'name') ~* 'refrigerante|coca|guaran[aá]|pepsi|sprite|fanta|soda'
 AND (((p->>'name') ~* '\mlata\M|\m350\s*ml\M' AND (p->>'price')::numeric=6)
 OR (p->>'name') ~* '\m1\s*(l\M|litros?\M)|\m1000\s*ml\M'),false)
$$;
REVOKE ALL ON FUNCTION public.catalog_daily_drink_allowed(jsonb) FROM PUBLIC,anon,authenticated;
DO $$
DECLARE d text; target text := 'IF channel=''daily-menu'' AND (p IS NULL OR p->>''id''<>daily->>''productId'') THEN RAISE EXCEPTION ''Item não pertence à oferta do dia''; END IF;';
BEGIN
 d:=pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 IF position(target IN d)=0 THEN RAISE EXCEPTION 'Daily menu validation not found'; END IF;
 d:=replace(d,target,'IF channel=''daily-menu'' AND (p IS NULL OR (p->>''id''<>daily->>''productId'' AND NOT public.catalog_daily_drink_allowed(p))) THEN RAISE EXCEPTION ''Item não pertence à oferta do dia''; END IF;');
 d:=replace(d,'SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;', 'IF channel=''daily-menu'' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(_order->''items'') l WHERE l->>''productId''=daily->>''productId'') THEN RAISE EXCEPTION ''Inclua a marmita da oferta no pedido''; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;');
 EXECUTE d;
END $$;