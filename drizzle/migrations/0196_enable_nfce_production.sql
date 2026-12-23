-- Explicit opt-in per real sale; no automatic emission, no migration-triggered network call.
-- Keep tests and real fiscal documents separately unique.
ALTER TABLE public.order_fiscal_issues ADD COLUMN issuer_cnpj text CHECK(issuer_cnpj IS NULL OR issuer_cnpj ~ '^[0-9]{14}$');
ALTER TABLE public.order_fiscal_issues DROP CONSTRAINT order_fiscal_issues_environment_check;
ALTER TABLE public.order_fiscal_issues ADD CONSTRAINT order_fiscal_issues_environment_check CHECK(environment IN (1,2));
ALTER TABLE public.order_fiscal_issues DROP CONSTRAINT order_fiscal_issues_order_id_key;
ALTER TABLE public.order_fiscal_issues ADD CONSTRAINT order_fiscal_issues_order_environment_key UNIQUE(order_id,environment);
COMMENT ON TABLE public.order_fiscal_issues IS 'Fiscal attempts per order/environment; authorized production requires verified SEFAZ response. Uncertain or rejected attempts are never automatically resent.';

CREATE OR REPLACE FUNCTION public.prepare_fiscal_composed_order(
 p_order_id text, p_user_id uuid, p_claim boolean DEFAULT false,
 p_expected jsonb DEFAULT NULL, p_frozen_order jsonb DEFAULT NULL,
 p_environment integer DEFAULT 2, p_expected_issuer text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE snapshot jsonb; target jsonb; profiles jsonb; catalog jsonb; packet jsonb;
  issue public.order_fiscal_issues; frozen_profiles jsonb; source_total numeric; expanded_total numeric;
BEGIN
 IF p_environment IS NULL OR p_environment NOT IN (1,2) THEN RAISE EXCEPTION 'Ambiente fiscal inválido.'; END IF;
 IF NOT (public.has_role(p_user_id,'admin') OR public.has_role(p_user_id,'cashier')) THEN
   RAISE EXCEPTION 'Sem permissão para emitir notas fiscais.';
 END IF;
 -- Same order lock as the existing issuer; the fiscal snapshot is independent of the sale.
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=p_order_id;
 IF target IS NULL OR target->>'status'='cancelado' THEN RAISE EXCEPTION 'Pedido não encontrado ou cancelado.'; END IF;
 IF target->>'paymentStatus' IS DISTINCT FROM 'pago' OR coalesce((target->>'balanceDue')::numeric,0)>0 OR coalesce((target->>'refundDue')::numeric,0)>0 THEN
   RAISE EXCEPTION 'Conclua o recebimento e as diferenças do pedido antes de emitir.';
 END IF;
 SELECT * INTO issue FROM public.order_fiscal_issues WHERE order_id=p_order_id AND environment=p_environment;
 IF issue.id IS NOT NULL THEN
   RETURN jsonb_build_object('existing',true,'issue',to_jsonb(issue)-'frozen_order'-'frozen_profiles'-'xml_base64'-'document_base64');
 END IF;
 IF p_claim AND p_environment=1 THEN
   IF coalesce((target->>'createdAt')::numeric,0)<=0 OR (to_timestamp((target->>'createdAt')::numeric/1000) AT TIME ZONE 'America/Bahia')::date IS DISTINCT FROM (now() AT TIME ZONE 'America/Bahia')::date OR to_timestamp((target->>'createdAt')::numeric/1000)>now() THEN
     RAISE EXCEPTION 'Em produção, selecione uma venda de hoje. Vendas de datas anteriores exigem tratamento fiscal específico.';
   END IF;
   IF coalesce(p_expected_issuer,'') !~ '^[0-9]{14}$' OR NOT EXISTS (
     SELECT 1 FROM public.order_fiscal_issues t WHERE t.environment=2 AND t.status='authorized'
      AND t.sefaz_code IN (100,150) AND t.access_key ~ '^[0-9]{44}$'
      AND substring(t.access_key from 7 for 14)=p_expected_issuer
      AND substring(t.access_key from 21 for 2)='65' AND left(t.access_key,2)='29'
      AND nullif(t.protocol,'') IS NOT NULL
   ) THEN RAISE EXCEPTION 'Produção indisponível: conclua uma NFC-e autorizada em homologação para este emitente.'; END IF;
   IF length(regexp_replace(coalesce(target->'invoice'->>'document',''),'[^0-9]','','g'))=14 THEN
     RAISE EXCEPTION 'Venda com CNPJ: encaminhe para o fluxo de NF-e com o contador.';
   END IF;
 END IF;
 IF p_claim THEN
   PERFORM 1 FROM public.product_fiscal_profiles ORDER BY product_id FOR SHARE;
 END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.product_id),'[]'::jsonb) INTO profiles FROM public.product_fiscal_profiles p;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','price',p->'price') ORDER BY p->>'id',p->>'name'),'[]'::jsonb)
   INTO catalog FROM jsonb_array_elements(coalesce(snapshot->'products','[]'::jsonb)) p
   WHERE nullif(p->>'id','') IS NOT NULL AND nullif(p->>'name','') IS NOT NULL;
 packet := jsonb_build_object('existing',false,'order',target,'profiles',profiles,'catalog',catalog);
 IF NOT p_claim THEN RETURN packet; END IF;
 IF p_expected IS DISTINCT FROM packet THEN RAISE EXCEPTION 'Pedido, preços ou cadastro fiscal mudaram. Confira novamente antes de emitir.'; END IF;
 IF coalesce((target->'invoice'->>'requested')::boolean,false)=false THEN RAISE EXCEPTION 'Marque este pedido como Com nota antes de enviar.'; END IF;
 IF coalesce((target->'invoice'->>'issued')::boolean,false) THEN RAISE EXCEPTION 'Pedido marcado como já emitido. Confira a nota existente.'; END IF;
 -- Only the authenticated server obtains this service-role RPC. It sends the already-validated composition.
 IF p_frozen_order IS NULL OR (p_frozen_order-'items') IS DISTINCT FROM (target-'items')
    OR jsonb_typeof(p_frozen_order->'items') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_frozen_order->'items') NOT BETWEEN 1 AND 990 THEN
    RAISE EXCEPTION 'Composição fiscal inválida para este pedido.';
 END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_frozen_order->'items') i
    WHERE nullif(i->>'productId','') IS NULL OR coalesce((i->>'price')::numeric,0)<=0 OR coalesce((i->>'qty')::numeric,0)<=0
    OR round((i->>'price')::numeric*(i->>'qty')::numeric,2)<=0) THEN
    RAISE EXCEPTION 'Quantidade ou preço fiscal inválido.';
 END IF;
 SELECT sum(round((i->>'price')::numeric*(i->>'qty')::numeric,2)) INTO source_total FROM jsonb_array_elements(target->'items') i;
 SELECT sum(round((i->>'price')::numeric*(i->>'qty')::numeric,2)) INTO expanded_total FROM jsonb_array_elements(p_frozen_order->'items') i;
 IF source_total IS DISTINCT FROM expanded_total OR source_total<=0 THEN RAISE EXCEPTION 'O rateio dos combos não fecha com o total da venda.'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_frozen_order->'items') i
   LEFT JOIN public.product_fiscal_profiles p ON p.product_id=i->>'productId'
   WHERE p.product_id IS NULL OR p.status<>'validated' OR coalesce(p.ncm,'') !~ '^[0-9]{8}$'
   OR coalesce(p.cfop,'') !~ '^5[0-9]{3}$' OR coalesce(p.csosn,'') NOT IN ('102','103','300','400','500')
   OR coalesce(p.origin,'') !~ '^[0-8]$' OR coalesce(p.pis_cst,'') NOT IN ('04','06','07','08','09','99')
   OR coalesce(p.cofins_cst,'') NOT IN ('04','06','07','08','09','99')
   OR coalesce(p.cest,'') !~ '^([0-9]{7})?$'
   OR (p.csosn='500' AND (p.cfop<>'5405' OR p.supply_type<>'resale' OR coalesce(p.cest,'') !~ '^[0-9]{7}$'))
   OR (p.cfop='5405' AND p.csosn<>'500')
   OR lower(regexp_replace(trim(i->>'name'),'[[:space:]]+',' ','g')) IN
     ('combo 2 bananaconnect','combo connectburg+ batata p+ refrigerante lata','combo promocional 2 connect + 2 refrigerante lata','ultrakids')
 ) THEN RAISE EXCEPTION 'Componente sem cadastro fiscal validado ou tributação incompatível. Confira NCM, CEST, CFOP e CSTs.'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.product_id),'[]'::jsonb) INTO frozen_profiles
 FROM public.product_fiscal_profiles p
 WHERE p.product_id IN (SELECT i->>'productId' FROM jsonb_array_elements(p_frozen_order->'items') i);
 INSERT INTO public.order_fiscal_issues(order_id,reference,environment,status,frozen_order,frozen_profiles,requested_by,issuer_cnpj)
 VALUES(p_order_id,CASE WHEN p_environment=1 THEN 'ultrabrasa-prod-' ELSE 'ultrabrasa-homolog-' END||p_order_id,p_environment,'sending',p_frozen_order,frozen_profiles,p_user_id,CASE WHEN p_environment=1 THEN p_expected_issuer ELSE NULL END) RETURNING * INTO issue;
 RETURN jsonb_build_object('existing',false,'order',p_frozen_order,'profiles',frozen_profiles,'issueId',issue.id);
END $$;
REVOKE ALL ON FUNCTION public.prepare_fiscal_composed_order(text,uuid,boolean,jsonb,jsonb,integer,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_fiscal_composed_order(text,uuid,boolean,jsonb,jsonb,integer,text) TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_fiscal_composed_test_order(p_order_id text,p_user_id uuid,p_claim boolean DEFAULT false,p_expected jsonb DEFAULT NULL,p_frozen_order jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=public AS $$
 SELECT public.prepare_fiscal_composed_order(p_order_id,p_user_id,p_claim,p_expected,p_frozen_order,2,NULL);
$$;
REVOKE ALL ON FUNCTION public.prepare_fiscal_composed_test_order(text,uuid,boolean,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_fiscal_composed_test_order(text,uuid,boolean,jsonb,jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.prepare_fiscal_test_order(text,uuid,boolean) FROM service_role;

-- Keep the commercial marker synchronized only after a real SEFAZ authorization.
CREATE OR REPLACE FUNCTION public.sync_production_order_invoice(p_issue_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE snapshot jsonb; target jsonb; issue public.order_fiscal_issues; v_invoice jsonb;
BEGIN
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT * INTO issue FROM public.order_fiscal_issues WHERE id=p_issue_id AND environment=1 AND status='authorized';
 IF issue.id IS NULL OR coalesce(issue.sefaz_code,0) NOT IN (100,150) OR coalesce(issue.access_key,'') !~ '^[0-9]{44}$'
 OR coalesce(issue.number,'') !~ '^[0-9]+$' OR coalesce(issue.protocol,'') !~ '^[0-9]{15}$' OR coalesce(issue.issuer_cnpj,'') !~ '^[0-9]{14}$' OR substring(issue.access_key from 7 for 14) IS DISTINCT FROM issue.issuer_cnpj OR left(issue.access_key,2)<>'29' OR substring(issue.access_key from 21 for 2)<>'65' THEN RETURN false; END IF;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=issue.order_id;
 IF target IS NULL THEN RETURN false; END IF;
 IF coalesce((target->'invoice'->>'issued')::boolean,false) AND target->'invoice'->>'number'=issue.number THEN RETURN true; END IF;
 v_invoice=coalesce(target->'invoice','{}'::jsonb)||jsonb_build_object('requested',true,'document',coalesce(issue.frozen_order->'invoice'->>'document',''),'issued',true,'number',issue.number,'updatedAt',(extract(epoch from now())*1000)::bigint);
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=issue.order_id THEN o||jsonb_build_object('invoice',v_invoice) ELSE o END ORDER BY ord)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') WITH ORDINALITY AS t(o,ord);
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.sync_production_order_invoice(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.sync_production_order_invoice(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.set_pdv_order_invoice(order_id text, invoice jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE snapshot jsonb; target jsonb; v_doc text; v_number text; v_requested boolean; v_issued boolean; v_invoice jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente o administrador ou o caixa pode marcar nota fiscal'; END IF;
 IF jsonb_typeof(invoice) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'Dados da nota inválidos'; END IF;
 v_requested=coalesce((invoice->>'requested')::boolean,false);
 v_issued=v_requested AND coalesce((invoice->>'issued')::boolean,false);
 v_doc=regexp_replace(coalesce(invoice->>'document',''),'[^0-9]','','g');
 IF v_doc<>'' AND length(v_doc) NOT IN (11,14) THEN RAISE EXCEPTION 'CPF ou CNPJ inválido'; END IF;
 v_number=left(trim(coalesce(invoice->>'number','')),40);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 IF EXISTS (SELECT 1 FROM public.order_fiscal_issues f WHERE f.order_id=set_pdv_order_invoice.order_id AND f.environment=1) THEN
   RAISE EXCEPTION 'Este pedido possui registro fiscal em produção. Consulte o resultado no painel fiscal.';
 END IF;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=set_pdv_order_invoice.order_id;
 IF target IS NULL THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
 IF target->>'status'='cancelado' THEN RAISE EXCEPTION 'Comanda cancelada'; END IF;
 v_invoice=jsonb_build_object('requested',v_requested,'document',CASE WHEN v_requested THEN v_doc ELSE '' END,'issued',v_issued,'number',CASE WHEN v_issued THEN v_number ELSE '' END,'updatedAt',(extract(epoch from now())*1000)::bigint);
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=set_pdv_order_invoice.order_id THEN o||jsonb_build_object('invoice',v_invoice) ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 RETURN v_invoice;
END $fn$;
REVOKE ALL ON FUNCTION public.set_pdv_order_invoice(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_pdv_order_invoice(text,jsonb) TO authenticated,service_role;
