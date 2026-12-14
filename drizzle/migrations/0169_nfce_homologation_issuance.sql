ALTER TABLE public.product_fiscal_profiles ADD COLUMN pis_cst text, ADD COLUMN cofins_cst text;
CREATE OR REPLACE FUNCTION public.save_product_fiscal_emission_profile(input jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE old_row jsonb; new_row jsonb; actor text; BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador altera o cadastro fiscal.'; END IF;
 IF coalesce(input->>'pis_cst','') !~ '^([0-9]{2})?$' OR coalesce(input->>'cofins_cst','') !~ '^([0-9]{2})?$' THEN RAISE EXCEPTION 'PIS e COFINS devem ter dois dígitos.'; END IF;
 IF input->>'status'='validated' AND (nullif(input->>'pis_cst','') IS NULL OR nullif(input->>'cofins_cst','') IS NULL OR length(trim(coalesce(input->>'reason','')))<3) THEN RAISE EXCEPTION 'Informe PIS, COFINS e o motivo da validação pelo contador.'; END IF;
 SELECT to_jsonb(p) INTO old_row FROM public.product_fiscal_profiles p WHERE product_id=input->>'product_id' FOR UPDATE;
 PERFORM public.save_product_fiscal_profile(input);
 UPDATE public.product_fiscal_profiles SET pis_cst=nullif(input->>'pis_cst',''),cofins_cst=nullif(input->>'cofins_cst','') WHERE product_id=input->>'product_id' RETURNING to_jsonb(product_fiscal_profiles) INTO new_row;
 SELECT display_name INTO actor FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.product_fiscal_history(product_id,before,after,reason,actor,actor_name) VALUES(input->>'product_id',old_row,new_row,left(coalesce(input->>'reason',''),500),auth.uid(),actor);
 RETURN new_row; END $$;
REVOKE ALL ON FUNCTION public.save_product_fiscal_emission_profile(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_product_fiscal_emission_profile(jsonb) TO authenticated;
CREATE TABLE public.order_fiscal_issues (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id text NOT NULL UNIQUE,reference text NOT NULL UNIQUE,
 environment integer NOT NULL DEFAULT 2 CHECK(environment=2),
 status text NOT NULL CHECK(status IN ('sending','authorized','rejected','uncertain','cancelled','denied')),
 frozen_order jsonb NOT NULL, frozen_profiles jsonb NOT NULL, requested_by uuid NOT NULL,
 number text,access_key text,protocol text,sefaz_code integer,message text NOT NULL DEFAULT '',
 xml_base64 text,document_base64 text,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_fiscal_issues_created_idx ON public.order_fiscal_issues(created_at DESC);
GRANT SELECT ON public.order_fiscal_issues TO authenticated;
GRANT ALL ON public.order_fiscal_issues TO service_role;
ALTER TABLE public.order_fiscal_issues ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff reads fiscal test issues" ON public.order_fiscal_issues FOR SELECT TO authenticated USING(public.has_role((select auth.uid()),'admin') OR public.has_role((select auth.uid()),'cashier'));
CREATE OR REPLACE FUNCTION public.read_fiscal_order_candidates(p_search text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result jsonb; BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão para consultar notas fiscais.'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',o->>'id','number',o->'number','customer',o->>'customer','createdAt',o->'createdAt','requested',coalesce(o->'invoice'->'requested','false'::jsonb))),'[]') INTO result FROM (
 SELECT o FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'status'<>'cancelado' AND o->>'paymentStatus'='pago' AND (p_search='' OR position(lower(left(p_search,80)) in lower(coalesce(o->>'number','')||' '||coalesce(o->>'customer','')))>0) ORDER BY (o->>'createdAt')::numeric DESC LIMIT 30) q;
 RETURN result; END $$;
REVOKE ALL ON FUNCTION public.read_fiscal_order_candidates(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_fiscal_order_candidates(text) TO authenticated;
CREATE OR REPLACE FUNCTION public.prepare_fiscal_test_order(p_order_id text,p_user_id uuid,p_claim boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE snapshot jsonb; target jsonb; profiles jsonb; issue public.order_fiscal_issues; BEGIN
 IF NOT (public.has_role(p_user_id,'admin') OR public.has_role(p_user_id,'cashier')) THEN RAISE EXCEPTION 'Sem permissão para emitir notas fiscais.'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=p_order_id;
 IF target IS NULL OR target->>'status'='cancelado' THEN RAISE EXCEPTION 'Pedido não encontrado ou cancelado.'; END IF;
 IF target->>'paymentStatus' IS DISTINCT FROM 'pago' OR coalesce((target->>'balanceDue')::numeric,0)>0 OR coalesce((target->>'refundDue')::numeric,0)>0 THEN RAISE EXCEPTION 'Conclua o recebimento e as diferenças do pedido antes de emitir.'; END IF;
 SELECT * INTO issue FROM public.order_fiscal_issues WHERE order_id=p_order_id;
 IF issue.id IS NOT NULL THEN RETURN jsonb_build_object('existing',true,'issue',to_jsonb(issue)-'frozen_order'-'frozen_profiles'-'xml_base64'-'document_base64'); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]') INTO profiles FROM public.product_fiscal_profiles p WHERE product_id IN (SELECT i->>'productId' FROM jsonb_array_elements(target->'items') i);
 IF p_claim THEN
 IF coalesce((target->'invoice'->>'requested')::boolean,false)=false THEN RAISE EXCEPTION 'Marque este pedido como Com nota antes de enviar.'; END IF;
 IF coalesce((target->'invoice'->>'issued')::boolean,false) THEN RAISE EXCEPTION 'Pedido marcado como já emitido. Confira a nota existente.'; END IF;
 IF jsonb_array_length(target->'items')=0 THEN RAISE EXCEPTION 'Pedido sem produtos.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(target->'items') i LEFT JOIN public.product_fiscal_profiles p ON p.product_id=i->>'productId' WHERE p.product_id IS NULL OR p.status<>'validated' OR p.ncm !~ '^[0-9]{8}$' OR p.cfop !~ '^[56][0-9]{3}$' OR p.csosn NOT IN ('102','103','300','400') OR p.origin !~ '^[0-8]$' OR p.pis_cst IS NULL OR p.cofins_cst IS NULL OR p.pis_cst NOT IN ('04','06','07','08','09') OR p.cofins_cst NOT IN ('04','06','07','08','09')) THEN RAISE EXCEPTION 'Cadastro fiscal incompleto ou tributação não suportada neste teste. Confira os produtos com o contador.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(target->'items') i WHERE (i->>'price')::numeric<=0 OR (i->>'qty')::numeric<=0) THEN RAISE EXCEPTION 'Quantidade ou preço inválido.'; END IF;
 INSERT INTO public.order_fiscal_issues(order_id,reference,status,frozen_order,frozen_profiles,requested_by) VALUES(p_order_id,'ultrabrasa-homolog-'||p_order_id,'sending',target,profiles,p_user_id) RETURNING * INTO issue;
 END IF;
 RETURN jsonb_build_object('existing',false,'order',target,'profiles',profiles,'issueId',issue.id); END $$;
REVOKE ALL ON FUNCTION public.prepare_fiscal_test_order(text,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_fiscal_test_order(text,uuid,boolean) TO service_role;
COMMENT ON TABLE public.order_fiscal_issues IS 'Homologation only. Unknown or sending attempts must be consulted, never automatically resent. Independent from paid order invoice marker.';