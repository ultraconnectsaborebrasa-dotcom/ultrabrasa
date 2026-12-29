-- Promotional sale prices remain canonical PDV prices. Only reference prices are catalog metadata.
ALTER TABLE public.catalog_products ADD COLUMN IF NOT EXISTS regular_price numeric;
ALTER TABLE public.catalog_products ADD COLUMN IF NOT EXISTS promotion_price numeric;
ALTER TABLE public.catalog_products ADD CONSTRAINT catalog_promotion_valid CHECK (
  (regular_price IS NULL AND promotion_price IS NULL) OR
  (regular_price IS NOT NULL AND promotion_price IS NOT NULL AND promotion_price > 0 AND regular_price > promotion_price
    AND regular_price <= 999999.99 AND round(regular_price,2)=regular_price AND round(promotion_price,2)=promotion_price)
);
ALTER TABLE public.delivery_couriers ADD COLUMN IF NOT EXISTS map_color text CHECK (map_color ~ '^#[0-9A-Fa-f]{6}$');

-- A manual price edit or deletion ends a promotion, without restoring an obsolete price.
CREATE OR REPLACE FUNCTION public.clear_stale_catalog_promotions()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF OLD.data->'products' IS DISTINCT FROM NEW.data->'products' THEN
    UPDATE public.catalog_products c SET regular_price=NULL,promotion_price=NULL,updated_at=now()
    WHERE c.promotion_price IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(coalesce(NEW.data->'products','[]'::jsonb)) p
      WHERE p->>'id'=c.product_id AND (p->>'price')::numeric=c.promotion_price
    );
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.clear_stale_catalog_promotions() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER clear_stale_catalog_promotions AFTER UPDATE OF data ON public.pdv_state
FOR EACH ROW EXECUTE FUNCTION public.clear_stale_catalog_promotions();

-- The expected effective price and expected reference price detect edits by another terminal.
CREATE OR REPLACE FUNCTION public.set_catalog_product_promotion(
  p_product_id text, p_expected_price numeric, p_expected_regular numeric, p_promotion_price numeric
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE snapshot jsonb; product jsonb; original numeric; current_price numeric; next_price numeric;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administrador'; END IF;
  PERFORM pg_advisory_xact_lock(742019);
  SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
  SELECT value INTO product FROM jsonb_array_elements(snapshot->'products') WHERE value->>'id'=p_product_id;
  IF product IS NULL THEN RAISE EXCEPTION 'Produto não encontrado'; END IF;
  current_price=(product->>'price')::numeric;
  SELECT regular_price INTO original FROM public.catalog_products WHERE product_id=p_product_id AND promotion_price=current_price FOR UPDATE;
  IF current_price IS DISTINCT FROM p_expected_price OR original IS DISTINCT FROM p_expected_regular THEN
    RAISE EXCEPTION 'Preço alterado em outro terminal. Atualize o cardápio antes de tentar novamente.';
  END IF;
  IF p_promotion_price IS NULL THEN
    IF original IS NULL THEN RAISE EXCEPTION 'Não há promoção ativa'; END IF;
    next_price=original;
  ELSE
    original=coalesce(original,current_price);
    IF original IS NULL OR original>999999.99 OR round(original,2)<>original OR p_promotion_price<=0
      OR p_promotion_price>=original OR round(p_promotion_price,2)<>p_promotion_price THEN
      RAISE EXCEPTION 'O preço promocional deve ser positivo e menor que o original, com até duas casas decimais';
    END IF;
    next_price=p_promotion_price;
  END IF;
  UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{products}',(
    SELECT jsonb_agg(CASE WHEN value->>'id'=p_product_id THEN jsonb_set(value,'{price}',to_jsonb(next_price)) ELSE value END ORDER BY ord)
    FROM jsonb_array_elements(snapshot->'products') WITH ORDINALITY AS p(value,ord)
  )), revision=revision+1,updated_at=now() WHERE id=1;
  INSERT INTO public.catalog_products(product_id,regular_price,promotion_price,updated_at)
  VALUES(p_product_id,CASE WHEN p_promotion_price IS NOT NULL THEN original END,p_promotion_price,now())
  ON CONFLICT(product_id) DO UPDATE SET regular_price=EXCLUDED.regular_price,promotion_price=EXCLUDED.promotion_price,updated_at=now();
  RETURN jsonb_build_object('price',next_price,'regularPrice',CASE WHEN p_promotion_price IS NOT NULL THEN original END);
END $$;
REVOKE ALL ON FUNCTION public.set_catalog_product_promotion(text,numeric,numeric,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_catalog_product_promotion(text,numeric,numeric,numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_delivery_courier_color(p_courier_id uuid,p_color text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administrador'; END IF;
  IF p_color IS NOT NULL AND p_color !~ '^#[0-9A-Fa-f]{6}$' THEN RAISE EXCEPTION 'Cor inválida'; END IF;
  UPDATE public.delivery_couriers SET map_color=lower(p_color) WHERE id=p_courier_id AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entregador não encontrado'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.set_delivery_courier_color(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_delivery_courier_color(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.read_public_catalog()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'stockExhausted', COALESCE((SELECT (business->>'stockExhausted')::boolean FROM public.whatsapp_settings WHERE id = 1), false),
    'settings', (SELECT config FROM public.catalog_settings WHERE id = 1),
    'products', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', p->>'id', 'name', p->>'name', 'category', p->>'category',
        'price', (p->>'price')::numeric,
        'regularPrice', CASE WHEN c.promotion_price=(p->>'price')::numeric THEN c.regular_price END,
        'available', (p->>'stock') IS NULL OR (p->>'stock')::numeric > 0,
        'description', COALESCE(c.description, ''), 'image', c.image_url,
        'illustrative', COALESCE(c.illustrative, true), 'featured', COALESCE(c.featured, false),
        'sort', COALESCE(c.sort, 0)
      ) ORDER BY COALESCE(c.sort,0), p->>'name')
      FROM public.pdv_state s, jsonb_array_elements(s.data->'products') p
      LEFT JOIN public.catalog_products c ON c.product_id = p->>'id'
      WHERE s.id = 1 AND COALESCE((p->>'active')::boolean, true)
        AND COALESCE(c.published, true) AND COALESCE((p->>'price')::numeric,0) > 0
    ), '[]'::jsonb),
    'dailyOffer', (
      SELECT jsonb_build_object(
        'productId',p.product->>'id',
        'name',p.product->>'name',
        'title',cs.config->'dailyOffer'->>'title',
        'description',cs.config->'dailyOffer'->>'description',
        'accompaniments',coalesce(cs.config->'dailyOffer'->'accompaniments','[]'::jsonb),
        'active',coalesce((cs.config->'dailyOffer'->>'active')::boolean,false),
        'price',(p.product->>'price')::numeric,
        'regularPrice', CASE WHEN c.promotion_price=(p.product->>'price')::numeric THEN c.regular_price END,
        'stock',p.product->'stock',
        'minStock',coalesce((p.product->>'minStock')::integer,0),
        'available',coalesce((p.product->>'active')::boolean,true)
          AND coalesce(c.published,true)
          AND coalesce((p.product->>'price')::numeric,0)>0
          AND (p.product->'stock' IS NULL OR (p.product->>'stock')::numeric>0),
        'image',c.image_url
      )
      FROM public.catalog_settings cs
      CROSS JOIN public.pdv_state s
      CROSS JOIN LATERAL (
        SELECT value AS product FROM jsonb_array_elements(s.data->'products')
        WHERE value->>'id'=cs.config->'dailyOffer'->>'productId' LIMIT 1
      ) p
      LEFT JOIN public.catalog_products c ON c.product_id=p.product->>'id'
      WHERE cs.id=1 AND s.id=1 AND cs.config->'dailyOffer' IS NOT NULL
    )
  )
$$;
REVOKE ALL ON FUNCTION public.read_public_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_public_catalog() TO anon, authenticated, service_role;

