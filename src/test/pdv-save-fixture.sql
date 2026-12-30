CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.has_role(uid uuid,r text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT uid='00000000-0000-0000-0000-000000000001'::uuid AND r='admin' $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,display_name text);
INSERT INTO public.profiles VALUES('00000000-0000-0000-0000-000000000001','Synthetic Admin');
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb,revision integer,updated_at timestamptz DEFAULT now());
CREATE TABLE public.test_trigger_log(rev integer);
CREATE FUNCTION public.test_trigger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN INSERT INTO public.test_trigger_log VALUES(NEW.revision);RETURN NEW;END $$;
CREATE TRIGGER test_trigger AFTER INSERT OR UPDATE ON public.pdv_state FOR EACH ROW EXECUTE FUNCTION public.test_trigger();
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
IF EXISTS(SELECT 1 FROM jsonb_array_elements(payload->'orders') o WHERE o->>'type'='Mesa' AND o->>'status'='cozinha' AND (NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(current_row.data->'orders','[]')) prev WHERE prev->>'id'=o->>'id') OR o->'tableNumber' IS NOT NULL AND o->'tableNumber'<>'null'::jsonb) AND (o->>'tableNumber' IS NULL OR (o->>'tableNumber')::integer NOT BETWEEN 1 AND 5)) THEN RAISE EXCEPTION 'Escolha uma das cinco mesas'; END IF;
SELECT display_name INTO actor_name FROM public.profiles WHERE id=auth.uid();
SELECT jsonb_set(payload,'{orders}',coalesce(jsonb_agg(CASE WHEN NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(current_row.data->'orders','[]')) prev WHERE prev->>'id'=o->>'id') THEN o||jsonb_build_object('sellerId',auth.uid(),'sellerName',actor_name) ELSE o END),'[]'::jsonb)) INTO payload FROM jsonb_array_elements(payload->'orders') o;
INSERT INTO public.pdv_state(id,data,revision) VALUES(1,payload,1) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data,revision=pdv_state.revision+1,updated_at=now() RETURNING * INTO result;
RETURN result;
END $function$;

REVOKE ALL ON FUNCTION public.save_pdv_state(jsonb,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_pdv_state(jsonb,integer) TO authenticated,service_role;
CREATE TEMP TABLE cases(id text PRIMARY KEY,prior jsonb,proposed jsonb);
WITH rows AS (SELECT jsonb_agg(jsonb_build_object('id','s'||i,'type','Balcão','status','retirado','sellerName','Original','payments',jsonb_build_array(jsonb_build_object('method','Pix','amount',20)),'note',repeat('x',800)) ORDER BY i) AS orders FROM generate_series(1,1479)i),
 base AS (SELECT jsonb_build_object('orders',orders,'products',jsonb_build_array(jsonb_build_object('id','p','name','Produto','stock',10)),'cash',jsonb_build_object('open',true),'settings','{}'::jsonb,'nextNumber',1480) AS v FROM rows)
INSERT INTO cases SELECT 'large',v,jsonb_set(v,'{orders}',(v->'orders')||jsonb_build_array(jsonb_build_object('id','new','type','Mesa','status','cozinha','tableNumber',3,'sellerName','Spoof'))) FROM base;
INSERT INTO cases VALUES ('duplicate-null', '{"orders":[{"id":"same"},{"id":"same"},{"note":"legacy"}],"products":[],"cash":{},"settings":{}}','{"orders":[{"id":"same","sellerName":"Old"},{"id":"same","sellerName":"Old2"},{"note":"new-null-id"},{"id":"new","type":"Mesa","status":"cozinha","tableNumber":1}],"products":[null,{"id":"ok","name":"Valid"},{"name":"Invalid"}],"cash":{},"settings":{}}');
CREATE TEMP TABLE expected(id text PRIMARY KEY,data jsonb,revision integer,trigger_count bigint);
CREATE TEMP TABLE timings(phase text,ms numeric);
CREATE FUNCTION public.test_save_errors() RETURNS void LANGUAGE plpgsql AS $$
DECLARE original jsonb; prior_rev integer; caught boolean;
BEGIN
 SELECT data,revision INTO original,prior_rev FROM public.pdv_state WHERE id=1;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
 caught:=false;BEGIN PERFORM public.save_pdv_state(original,prior_rev);EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Somente administrador%' THEN RAISE;END IF;caught:=true;END;
 IF NOT caught THEN RAISE EXCEPTION 'Unauthorized write accepted';END IF;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
 caught:=false;BEGIN PERFORM public.save_pdv_state(original,prior_rev-1);EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Dados atualizados%' THEN RAISE;END IF;caught:=true;END;
 IF NOT caught THEN RAISE EXCEPTION 'Stale revision accepted';END IF;
 caught:=false;BEGIN PERFORM public.save_pdv_state(jsonb_set(original,'{orders}',(original->'orders')||'[{"id":"bad","type":"Mesa","status":"cozinha","tableNumber":6}]'),prior_rev);EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Escolha uma%' THEN RAISE;END IF;caught:=true;END;
 IF NOT caught THEN RAISE EXCEPTION 'Invalid table accepted';END IF;
 IF EXISTS(SELECT 1 FROM public.pdv_state WHERE id=1 AND (data IS DISTINCT FROM original OR revision<>prior_rev)) THEN RAISE EXCEPTION 'Rejected case modified state';END IF;
END $$;
