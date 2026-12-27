-- Execute after fixture + proposed RPC on disposable CI only.
DO $$
BEGIN
 IF has_function_privilege('anon','public.ultrabrasa_read_pdv_delta_v1(integer,jsonb)','EXECUTE') OR
    has_function_privilege('service_role','public.ultrabrasa_read_pdv_delta_v1(integer,jsonb)','EXECUTE') OR
    NOT has_function_privilege('authenticated','public.ultrabrasa_read_pdv_delta_v1(integer,jsonb)','EXECUTE') THEN
  RAISE EXCEPTION 'Unexpected EXECUTE grants';
 END IF;
 IF EXISTS(SELECT 1 FROM pg_proc WHERE oid='public.ultrabrasa_read_pdv_delta_v1(integer,jsonb)'::regprocedure AND (prosecdef OR provolatile<>'s')) THEN
  RAISE EXCEPTION 'Function must be stable invoker';
 END IF;
END $$;
SET ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',false);
DO $$ BEGIN
 BEGIN PERFORM public.ultrabrasa_read_pdv_delta_v1(0,'[]'); RAISE EXCEPTION 'Cashier access unexpectedly succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
CREATE TEMP TABLE baseline AS SELECT public.ultrabrasa_read_pdv_delta_v1(0,'[]') AS response;
DO $$ DECLARE v jsonb; BEGIN
 SELECT response INTO v FROM baseline;
 IF v->>'kind' IS DISTINCT FROM 'full' OR v->>'revision' IS DISTINCT FROM '10'
    OR jsonb_array_length(v->'inventory')<>100 OR v->'data' ? 'draft' THEN RAISE EXCEPTION 'Invalid initial snapshot'; END IF;
 IF public.ultrabrasa_read_pdv_delta_v1(10,'[{}]')->>'kind' IS DISTINCT FROM 'fallback' OR
    public.ultrabrasa_read_pdv_delta_v1(10,jsonb_build_array((v->'inventory')->0,(v->'inventory')->0))->>'kind' IS DISTINCT FROM 'fallback' THEN RAISE EXCEPTION 'Invalid inventory accepted'; END IF;
END $$;
RESET ROLE;
-- Synthetic changes in isolated test only, including explicit removal and order reversal.
UPDATE public.pdv_state SET revision=12,data=jsonb_set(data,'{orders}',(
 SELECT jsonb_agg(CASE WHEN o->>'id'='o2' THEN jsonb_set(o,'{status}','"pronto"') ELSE o END ORDER BY ord DESC)
 FROM jsonb_array_elements(data->'orders') WITH ORDINALITY x(o,ord) WHERE o->>'id'<>'o1'
));
SET ROLE authenticated;
DO $$ DECLARE v jsonb; original jsonb; rebuilt jsonb; canonical jsonb; BEGIN
 SELECT response INTO original FROM baseline;
 v:=public.ultrabrasa_read_pdv_delta_v1(10,original->'inventory');
 IF v->>'kind' IS DISTINCT FROM 'delta' OR v->>'revision' IS DISTINCT FROM '12' OR v->>'baseRevision' IS DISTINCT FROM '10'
    OR v->'removedIds' IS DISTINCT FROM '["o1"]'::jsonb OR jsonb_array_length(v->'upserts')<>1 OR jsonb_array_length(v->'updatedHashes')<>1
    OR v->'orderIds'->>0 IS DISTINCT FROM 'o100' THEN RAISE EXCEPTION 'Invalid incremental response'; END IF;
 SELECT data-'draft' INTO canonical FROM public.pdv_state WHERE id=1;
 WITH old AS (SELECT o FROM jsonb_array_elements(original->'data'->'orders') o),
      changed AS (SELECT o FROM jsonb_array_elements(v->'upserts') o),
      seq AS (SELECT id,ord FROM jsonb_array_elements_text(v->'orderIds') WITH ORDINALITY x(id,ord))
 SELECT v->'shared'||jsonb_build_object('orders',jsonb_agg(coalesce(changed.o,old.o) ORDER BY seq.ord)) INTO rebuilt
 FROM seq LEFT JOIN old ON old.o->>'id'=seq.id LEFT JOIN changed ON changed.o->>'id'=seq.id;
 IF rebuilt IS DISTINCT FROM canonical THEN RAISE EXCEPTION 'Reconstructed state differs from canonical'; END IF;
 IF public.ultrabrasa_read_pdv_delta_v1(10,'[]')->>'kind' IS DISTINCT FROM 'full' THEN RAISE EXCEPTION 'Full fallback when delta is larger expected'; END IF;
END $$;
RESET ROLE;
