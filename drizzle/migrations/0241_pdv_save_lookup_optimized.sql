-- Atomic function replacement, with guard against unexpected production drift.
-- Same function signature, security, role check, transaction lock, revision check,
-- stock/payment triggers and return shape. Previous IDs are grouped once per pass.
DO $guard$
BEGIN
 PERFORM set_config('lock_timeout','2000',true);
 IF NOT EXISTS(SELECT 1 FROM pg_proc WHERE oid=to_regprocedure('public.save_pdv_state(jsonb,integer)')
  AND md5(prosrc)='d0a134481cafdb7b1e7e04aaa9e65814' AND prosecdef AND provolatile='v'
  AND proconfig=ARRAY['search_path=public']::text[]) THEN
  RAISE EXCEPTION 'save_pdv_state drift; abort optimization';
 END IF;
 EXECUTE $ddl$
CREATE OR REPLACE FUNCTION public.save_pdv_state(payload jsonb, expected_revision integer)
 RETURNS pdv_state
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE current_row public.pdv_state; result public.pdv_state; actor_name text;
BEGIN
IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administrador acessa valores e altera o PDV'; END IF;
PERFORM pg_advisory_xact_lock(742019);
SELECT * INTO current_row FROM public.pdv_state WHERE id=1 FOR UPDATE;
IF coalesce(current_row.revision,0)<>expected_revision THEN RAISE EXCEPTION 'Dados atualizados em outro terminal. Aguarde a sincronização e tente novamente.'; END IF;
IF jsonb_typeof(payload->'orders') IS DISTINCT FROM 'array' OR jsonb_typeof(payload->'products') IS DISTINCT FROM 'array' OR jsonb_typeof(payload->'settings') IS DISTINCT FROM 'object' OR jsonb_typeof(payload->'cash') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Dados inválidos'; END IF;
SELECT jsonb_set(payload,'{products}',coalesce(jsonb_agg(p.value) FILTER (WHERE jsonb_typeof(p.value)='object' AND nullif(p.value->>'id','') IS NOT NULL AND nullif(p.value->>'name','') IS NOT NULL),'[]'::jsonb)) INTO payload FROM jsonb_array_elements(payload->'products') AS p(value);
IF EXISTS(WITH previous_ids AS MATERIALIZED (SELECT DISTINCT prev->>'id' AS id FROM jsonb_array_elements(coalesce(current_row.data->'orders','[]')) prev) SELECT 1 FROM jsonb_array_elements(payload->'orders') o LEFT JOIN previous_ids prev ON prev.id=o->>'id' WHERE o->>'type'='Mesa' AND o->>'status'='cozinha' AND (prev.id IS NULL OR o->'tableNumber' IS NOT NULL AND o->'tableNumber'<>'null'::jsonb) AND (o->>'tableNumber' IS NULL OR (o->>'tableNumber')::integer NOT BETWEEN 1 AND 5)) THEN RAISE EXCEPTION 'Escolha uma das cinco mesas'; END IF;
SELECT display_name INTO actor_name FROM public.profiles WHERE id=auth.uid();
WITH previous_ids AS MATERIALIZED (SELECT DISTINCT prev->>'id' AS id FROM jsonb_array_elements(coalesce(current_row.data->'orders','[]')) prev)
SELECT jsonb_set(payload,'{orders}',coalesce(jsonb_agg(CASE WHEN prev.id IS NULL THEN o||jsonb_build_object('sellerId',auth.uid(),'sellerName',actor_name) ELSE o END ORDER BY ord),'[]'::jsonb)) INTO payload FROM jsonb_array_elements(payload->'orders') WITH ORDINALITY AS x(o,ord) LEFT JOIN previous_ids prev ON prev.id=o->>'id';
INSERT INTO public.pdv_state(id,data,revision) VALUES(1,payload,1) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data,revision=pdv_state.revision+1,updated_at=now() RETURNING * INTO result;
RETURN result;
END $function$

$ddl$;
END $guard$;
