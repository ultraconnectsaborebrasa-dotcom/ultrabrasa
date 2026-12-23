CREATE OR REPLACE FUNCTION public.read_fiscal_order_candidates(p_search text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE result jsonb; BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão para consultar notas fiscais.'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.o->>'id','number',q.o->'number','customer',q.o->>'customer','createdAt',q.o->'createdAt',
   'requested',coalesce(q.o->'invoice'->'requested','false'::jsonb),
   'test',(SELECT f.status FROM public.order_fiscal_issues f WHERE f.order_id=q.o->>'id' AND f.environment=2),
   'prod',(SELECT f.status FROM public.order_fiscal_issues f WHERE f.order_id=q.o->>'id' AND f.environment=1)) ORDER BY q.created DESC),'[]') INTO result FROM (
 SELECT o, (o->>'createdAt')::numeric AS created FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'status'<>'cancelado' AND o->>'paymentStatus'='pago' AND (p_search='' OR position(lower(left(p_search,80)) in lower(coalesce(o->>'number','')||' '||coalesce(o->>'customer','')))>0) ORDER BY (o->>'createdAt')::numeric DESC LIMIT 30) q;
 RETURN result; END $function$;
REVOKE ALL ON FUNCTION public.read_fiscal_order_candidates(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_fiscal_order_candidates(text) TO authenticated;