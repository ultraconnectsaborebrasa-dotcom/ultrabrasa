-- Additive read-only RPC; register via the project's managed migration only after approval.
-- No production table, trigger, sequence, scheduled task or record is changed.
BEGIN;
CREATE OR REPLACE FUNCTION public.ultrabrasa_read_pdv_delta_v1(p_base_revision integer, p_inventory jsonb)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
DECLARE
  snap jsonb; rev integer; result jsonb;
  current_inventory jsonb; ordered_ids jsonb; changed_orders jsonb; changed_hashes jsonb; removed_ids jsonb;
  n integer; distinct_n integer;
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.has_role(auth.uid(),'admin'),false) THEN
    RAISE EXCEPTION 'Somente administrador' USING ERRCODE='42501';
  END IF;
  IF p_inventory IS NULL OR jsonb_typeof(p_inventory) IS DISTINCT FROM 'array' THEN
    RETURN jsonb_build_object('kind','fallback');
  END IF;
  IF jsonb_array_length(p_inventory)>5000 OR octet_length(p_inventory::text)>800000
     OR ((p_base_revision IS NULL OR p_base_revision=0) AND jsonb_array_length(p_inventory)<>0)
     OR p_base_revision<0 THEN RETURN jsonb_build_object('kind','fallback'); END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_inventory) v WHERE jsonb_typeof(v) IS DISTINCT FROM 'array') THEN
    RETURN jsonb_build_object('kind','fallback');
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_inventory) v WHERE jsonb_array_length(v)<>2
    OR jsonb_typeof(v->0) IS DISTINCT FROM 'string' OR jsonb_typeof(v->1) IS DISTINCT FROM 'string'
    OR length(v->>0) NOT BETWEEN 1 AND 128 OR (v->>1) !~ '^[0-9a-f]{64}$') THEN
    RETURN jsonb_build_object('kind','fallback');
  END IF;
  IF (SELECT count(DISTINCT v->>0) FROM jsonb_array_elements(p_inventory) v)<>jsonb_array_length(p_inventory) THEN
    RETURN jsonb_build_object('kind','fallback');
  END IF;
  -- One row read supplies both data and revision under the same statement snapshot.
  SELECT s.data-'draft',s.revision INTO snap,rev FROM public.pdv_state s WHERE s.id=1;
  IF NOT FOUND OR rev IS NULL OR jsonb_typeof(snap->'orders') IS DISTINCT FROM 'array' THEN RETURN jsonb_build_object('kind','fallback'); END IF;
  IF jsonb_array_length(snap->'orders')>5000 THEN RETURN jsonb_build_object('kind','fallback'); END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(snap->'orders') o WHERE jsonb_typeof(o->'id') IS DISTINCT FROM 'string'
    OR length(o->>'id') NOT BETWEEN 1 AND 128) THEN RETURN jsonb_build_object('kind','fallback'); END IF;
  WITH current_orders AS MATERIALIZED (
    SELECT o,ord,o->>'id' AS id,encode(sha256(convert_to(o::text,'UTF8')),'hex') AS digest
    FROM jsonb_array_elements(snap->'orders') WITH ORDINALITY AS x(o,ord)
  ), previous AS MATERIALIZED (
    SELECT v->>0 AS id,v->>1 AS digest FROM jsonb_array_elements(p_inventory) v
  ), compared AS (
    SELECT c.*,p.digest IS DISTINCT FROM c.digest AS changed
    FROM current_orders c LEFT JOIN previous p USING(id)
  )
  SELECT count(*)::integer,count(DISTINCT id)::integer,
    coalesce(jsonb_agg(jsonb_build_array(id,digest) ORDER BY ord),'[]'::jsonb),
    coalesce(jsonb_agg(id ORDER BY ord),'[]'::jsonb),
    coalesce(jsonb_agg(o ORDER BY ord) FILTER(WHERE changed),'[]'::jsonb),
    coalesce(jsonb_agg(jsonb_build_array(id,digest) ORDER BY ord) FILTER(WHERE changed),'[]'::jsonb),
    (SELECT coalesce(jsonb_agg(p.id ORDER BY p.id),'[]'::jsonb) FROM previous p LEFT JOIN current_orders c USING(id) WHERE c.id IS NULL)
  INTO n,distinct_n,current_inventory,ordered_ids,changed_orders,changed_hashes,removed_ids FROM compared;
  IF n<>distinct_n THEN RETURN jsonb_build_object('kind','fallback'); END IF;
  IF p_base_revision>0 AND p_base_revision<rev THEN
    result:=jsonb_build_object('kind','delta','baseRevision',p_base_revision,'revision',rev,'orderIds',ordered_ids,
      'removedIds',removed_ids,'upserts',changed_orders,'updatedHashes',changed_hashes,'shared',snap-'orders');
    -- Avoid a delta if the total uncompressed wire estimate is not smaller.
    IF octet_length(result::text)+octet_length(p_inventory::text)<octet_length(snap::text) THEN RETURN result; END IF;
  END IF;
  RETURN jsonb_build_object('kind','full','revision',rev,'data',snap,'inventory',current_inventory);
END;
$function$;
REVOKE ALL ON FUNCTION public.ultrabrasa_read_pdv_delta_v1(integer,jsonb) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ultrabrasa_read_pdv_delta_v1(integer,jsonb) TO authenticated;
COMMIT;
