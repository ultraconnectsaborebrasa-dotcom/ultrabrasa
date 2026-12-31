-- All marmitas (including instructions) and their soft drinks skip preparation.
-- Product categories/names come from the validated PDV inventory, never from the request.
CREATE OR REPLACE FUNCTION public.pdv_marmita_ready_order(p_items jsonb,p_products jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 WITH selected AS (
  SELECT lower(btrim(coalesce(p->>'category',''))) AS category,coalesce(p->>'name','') AS name
  FROM jsonb_array_elements(coalesce(p_items,'[]'::jsonb)) i
  LEFT JOIN LATERAL (SELECT value AS p FROM jsonb_array_elements(coalesce(p_products,'[]'::jsonb)) WHERE value->>'id'=i->>'productId' LIMIT 1) product ON true
 )
 SELECT coalesce(bool_or(category='marmitas') AND bool_and(
  category IN ('marmitas','refrigerantes','refrigerante') OR
  (category='bebidas' AND name ~* 'refrigerante|coca|guaran[aá]|pepsi|sprite|fanta|soda')
 ),false) FROM selected;
$$;
REVOKE ALL ON FUNCTION public.pdv_marmita_ready_order(jsonb,jsonb) FROM PUBLIC,anon,authenticated;

DO $migration$
DECLARE d text; anchor text; replacement text;
BEGIN
 -- The shared locked submission is used by cashier, operator, and WhatsApp/catalog acceptance.
 -- Change only the initial status; all existing validations, stock, notes and payment logic stay intact.
 d:=pg_get_functiondef('public.submit_pdv_operator(jsonb)'::regprocedure);
 IF position('public.pdv_marmita_ready_order(items,products)' IN d)=0 THEN
  anchor:=$a$CASE WHEN marmita_only THEN 'pronto' ELSE 'cozinha' END$a$;
  replacement:=$a$CASE WHEN public.pdv_marmita_ready_order(items,products) THEN 'pronto' ELSE 'cozinha' END$a$;
  IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'PDV initial stage anchor changed'; END IF;
  d:=replace(d,anchor,replacement);
  anchor:=$a$; marmita_only boolean=true;$a$;
  IF position(anchor IN d)=0 THEN RAISE EXCEPTION 'PDV marmita declaration changed'; END IF;
  d:=replace(d,anchor,';');
  anchor:=$a$IF lower(btrim(coalesce(product->>'category','')))<>'marmitas' THEN marmita_only=false; END IF;$a$;
  IF position(anchor IN d)=0 THEN RAISE EXCEPTION 'PDV marmita loop anchor changed'; END IF;
  d:=replace(d,anchor,'');
  EXECUTE d;
 END IF;
 -- Adding a refrigerante or another marmita to an already ready eligible order
 -- must not send that comanda back to preparation. All other additions retain the existing rule.
 d:=pg_get_functiondef('public.add_pdv_cashier_items(text,jsonb)'::regprocedure);
 IF position('public.pdv_marmita_ready_order' IN d)=0 THEN
  anchor:=$a$'items',(o->'items')||added,'status','cozinha'$a$;
  replacement:=$a$'items',(o->'items')||added,'status',CASE WHEN o->>'status'='pronto' AND public.pdv_marmita_ready_order((o->'items')||added,products) THEN 'pronto' ELSE 'cozinha' END$a$;
  IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>1 THEN RAISE EXCEPTION 'PDV add-items stage anchor changed'; END IF;
  EXECUTE replace(d,anchor,replacement);
 END IF;
END $migration$;
