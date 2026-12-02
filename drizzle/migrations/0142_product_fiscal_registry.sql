CREATE TABLE public.product_fiscal_profiles (
  product_id text PRIMARY KEY,
  product_name text NOT NULL,
  supply_type text NOT NULL DEFAULT 'resale' CHECK (supply_type IN ('own','resale')),
  ncm text, cest text, cfop text, csosn text,
  origin text NOT NULL DEFAULT '0',
  status text NOT NULL DEFAULT 'provisional' CHECK (status IN ('provisional','pending','validated')),
  notes text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  updated_by_name text
);
CREATE TABLE public.product_fiscal_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id text NOT NULL,
  before jsonb,
  after jsonb NOT NULL,
  reason text NOT NULL DEFAULT '',
  actor uuid,
  actor_name text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_fiscal_history_product_idx ON public.product_fiscal_history (product_id, created_at DESC);
GRANT SELECT ON public.product_fiscal_profiles TO authenticated;
GRANT SELECT ON public.product_fiscal_history TO authenticated;
GRANT ALL ON public.product_fiscal_profiles TO service_role;
GRANT ALL ON public.product_fiscal_history TO service_role;
ALTER TABLE public.product_fiscal_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_fiscal_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins read fiscal profiles" ON public.product_fiscal_profiles FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));
CREATE POLICY "Admins read fiscal history" ON public.product_fiscal_history FOR SELECT TO authenticated
  USING ((select public.has_role((select auth.uid()), 'admin')));

CREATE OR REPLACE FUNCTION public.save_product_fiscal_profile(input jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  uid uuid := auth.uid();
  pid text := nullif(trim(input->>'product_id'),'');
  old_row public.product_fiscal_profiles;
  new_row public.product_fiscal_profiles;
  actor text;
  v_ncm text := nullif(regexp_replace(coalesce(input->>'ncm',''),'\D','','g'),'');
  v_cest text := nullif(regexp_replace(coalesce(input->>'cest',''),'\D','','g'),'');
  v_cfop text := nullif(regexp_replace(coalesce(input->>'cfop',''),'\D','','g'),'');
  v_csosn text := nullif(regexp_replace(coalesce(input->>'csosn',''),'\D','','g'),'');
  v_status text := coalesce(input->>'status','provisional');
BEGIN
  IF uid IS NULL OR NOT public.has_role(uid,'admin') THEN RAISE EXCEPTION 'Somente o administrador altera o cadastro fiscal.'; END IF;
  IF pid IS NULL OR nullif(trim(input->>'product_name'),'') IS NULL THEN RAISE EXCEPTION 'Produto inválido.'; END IF;
  IF v_ncm IS NOT NULL AND length(v_ncm)<>8 THEN RAISE EXCEPTION 'NCM deve ter 8 dígitos.'; END IF;
  IF v_cest IS NOT NULL AND length(v_cest)<>7 THEN RAISE EXCEPTION 'CEST deve ter 7 dígitos.'; END IF;
  IF v_cfop IS NOT NULL AND length(v_cfop)<>4 THEN RAISE EXCEPTION 'CFOP deve ter 4 dígitos.'; END IF;
  IF v_csosn IS NOT NULL AND length(v_csosn)<>3 THEN RAISE EXCEPTION 'CSOSN deve ter 3 dígitos.'; END IF;
  IF coalesce(input->>'origin','0') !~ '^[0-8]$' THEN RAISE EXCEPTION 'Origem inválida.'; END IF;
  IF coalesce(input->>'supply_type','resale') NOT IN ('own','resale') THEN RAISE EXCEPTION 'Tipo inválido.'; END IF;
  IF v_status NOT IN ('provisional','pending','validated') THEN RAISE EXCEPTION 'Situação inválida.'; END IF;
  IF v_status='validated' AND (v_ncm IS NULL OR v_cfop IS NULL OR v_csosn IS NULL) THEN
    RAISE EXCEPTION 'Para validar, preencha NCM, CFOP e CSOSN conferidos pelo contador.'; END IF;
  SELECT display_name INTO actor FROM public.profiles WHERE id=uid;
  SELECT * INTO old_row FROM public.product_fiscal_profiles WHERE product_id=pid FOR UPDATE;
  INSERT INTO public.product_fiscal_profiles AS p (product_id,product_name,supply_type,ncm,cest,cfop,csosn,origin,status,notes,updated_at,updated_by,updated_by_name)
  VALUES (pid,trim(input->>'product_name'),coalesce(input->>'supply_type','resale'),v_ncm,v_cest,v_cfop,v_csosn,coalesce(input->>'origin','0'),v_status,left(coalesce(input->>'notes',''),1000),now(),uid,actor)
  ON CONFLICT (product_id) DO UPDATE SET product_name=excluded.product_name,supply_type=excluded.supply_type,ncm=excluded.ncm,cest=excluded.cest,cfop=excluded.cfop,csosn=excluded.csosn,origin=excluded.origin,status=excluded.status,notes=excluded.notes,updated_at=now(),updated_by=uid,updated_by_name=actor
  RETURNING * INTO new_row;
  INSERT INTO public.product_fiscal_history(product_id,before,after,reason,actor,actor_name)
  VALUES (pid, CASE WHEN old_row.product_id IS NULL THEN NULL ELSE to_jsonb(old_row)-'updated_at'-'updated_by'-'updated_by_name' END,
          to_jsonb(new_row)-'updated_at'-'updated_by'-'updated_by_name', left(coalesce(input->>'reason',''),500), uid, actor);
  RETURN to_jsonb(new_row);
END $$;
REVOKE EXECUTE ON FUNCTION public.save_product_fiscal_profile(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_product_fiscal_profile(jsonb) TO authenticated, service_role;