-- Fiscal only. No changes to commercial orders, stock, prices, payments or production emission.
-- The accountant's approval was reported by the owner on 23/12/2026.
-- The exact-match import is audited; ambiguous names are not silently linked.
-- Homologation remains environment 2.

CREATE OR REPLACE FUNCTION public.prepare_fiscal_composed_test_order(
 p_order_id text, p_user_id uuid, p_claim boolean DEFAULT false,
 p_expected jsonb DEFAULT NULL, p_frozen_order jsonb DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE snapshot jsonb; target jsonb; profiles jsonb; catalog jsonb; packet jsonb;
  issue public.order_fiscal_issues; frozen_profiles jsonb; source_total numeric; expanded_total numeric;
BEGIN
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
 SELECT * INTO issue FROM public.order_fiscal_issues WHERE order_id=p_order_id;
 IF issue.id IS NOT NULL THEN
   RETURN jsonb_build_object('existing',true,'issue',to_jsonb(issue)-'frozen_order'-'frozen_profiles'-'xml_base64'-'document_base64');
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
 INSERT INTO public.order_fiscal_issues(order_id,reference,environment,status,frozen_order,frozen_profiles,requested_by)
 VALUES(p_order_id,'ultrabrasa-homolog-'||p_order_id,2,'sending',p_frozen_order,frozen_profiles,p_user_id) RETURNING * INTO issue;
 RETURN jsonb_build_object('existing',false,'order',p_frozen_order,'profiles',frozen_profiles,'issueId',issue.id);
END $$;
REVOKE ALL ON FUNCTION public.prepare_fiscal_composed_test_order(text,uuid,boolean,jsonb,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_fiscal_composed_test_order(text,uuid,boolean,jsonb,jsonb) TO service_role;

-- Import as an explicit admin-only operation. The source is the owner-approved
-- product codes (not XML, purchase prices, or customer data). Keep original origin
-- for existing products; for a newly matched resale, require origin review.
CREATE OR REPLACE FUNCTION public.apply_ultrabrasa_fiscal_20261223()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE uid uuid:=auth.uid(); actor text; snapshot jsonb; entry record; candidates jsonb; prod jsonb;
 old_profile public.product_fiscal_profiles; new_profile public.product_fiscal_profiles;
 unmatched jsonb:='[]'::jsonb; pending jsonb:='[]'::jsonb; applied integer:=0; vstatus text;
BEGIN
 IF uid IS NULL OR NOT public.has_role(uid,'admin') THEN RAISE EXCEPTION 'Somente administrador aplica a tabela fiscal.'; END IF;
 SELECT display_name INTO actor FROM public.profiles WHERE id=uid;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR SHARE;
 IF snapshot IS NULL THEN RAISE EXCEPTION 'Catálogo não encontrado.'; END IF;
 FOR entry IN SELECT * FROM (VALUES
  ('BananaConnect','own','16025000','5101','102','99','99','1707906'),
  ('ConnectBurguer','own','16025000','5101','102','99','99','1707906'),
  ('Hambúrguer','own','16025000','5101','102','99','99','1707906'),
  ('Ultra Burguer','own','16025000','5101','102','99','99','1707906'),
  ('Ultrasalada','own','16025000','5101','102','99','99','1707906'),
  ('SnackConnect','own','16023230','5101','102','99','99','1707900'),
  ('DuploConnect','own','16025000','5101','102','99','99','1707906'),
  ('Espeto de carne','own','16025000','5101','102','99','99','1707906'),
  ('Espeto de frango','own','16023220','5101','102','99','99','1707903'),
  ('Espeto misto','own','16025000','5101','102','99','99','1707906'),
  ('Espeto de coração','own','16023220','5101','102','99','99','1707903'),
  ('Pão de alho','own','19059090','5101','102','99','99','1706200'),
  ('Fritas Tradicionais P','own','20052000','5101','102','99','99','1703200'),
  ('Fritas tradicionais G','own','20052000','5101','102','99','99','1703200'),
  ('Fritas recheadas com cheddar P','own','20052000','5101','102','99','99','1703200'),
  ('Fritas com costela desfiada e Catupiry P','own','16025000','5101','102','99','99','1707906'),
  ('Farofa de feijão','own','19019090','5101','102','99','99',NULL::text),
  ('Farofa de manteiga','own','19019090','5101','102','99','99',NULL::text),
  ('Arroz','own','19049000','5101','102','99','99',NULL::text),
  ('Vinagrete','own','20019000','5101','102','99','99','1709000'),
  ('Aipim na manteiga','own','20059900','5101','102','99','99',NULL::text),
  ('Purê de aipim','own','20059900','5101','102','99','99',NULL::text),
  ('Pastel Frango','own','16023230','5101','102','99','99','1707900'),
  ('pizza','own','19059090','5101','102','99','99','1706201'),
  ('Pizza brotinho','own','19059090','5101','102','99','99','1706201'),
  ('quibe','own','16025000','5101','102','99','99','1707906'),
  ('Risole de carne','own','16025000','5101','102','99','99','1707906'),
  ('Coxinha','own','16023230','5101','102','99','99','1707900'),
  ('Enroladinho','own','16010000','5101','102','99','99','1707600'),
  ('Bolinho de queijo','own','19059090','5101','102','99','99','1703101'),
  ('Risole','own','16025000','5101','102','99','99','1707906'),
  ('Pastel','own','16023230','5101','102','99','99','1707900'),
  ('Empada','own','16023230','5101','102','99','99','1707900'),
  ('Sanduíche natural','own','16023230','5101','102','99','99','1707900'),
  ('Coca Cola (200ML)','resale','22021000','5405','500','06','06','0301001'),
  ('Coca Lata 350ml (Zero)','resale','22021000','5405','500','06','06','0301002'),
  ('Del Valle (450ML)','resale','22029900','5102','102','06','06','1711200'),
  ('Fanta Lata 350ml','resale','22021000','5405','500','06','06','0301002'),
  ('Gatorade','resale','22029900','5405','500','06','06','0301500'),
  ('Guaraná 350ml [Zero]','resale','22021000','5405','500','06','06','0301002'),
  ('H2O LIMONETO','resale','22021000','5405','500','06','06','0301002'),
  ('Juninho 200ml','resale','22029900','5102','102','06','06','1711200'),
  ('Pepsi Lata','resale','22021000','5405','500','06','06','0301002'),
  ('Soda limão 1LT','resale','22021000','5405','500','06','06','0301001'),
  ('Soda Limão Lata 350ml','resale','22021000','5405','500','06','06','0301002'),
  ('Sukita 350ml','resale','22021000','5405','500','06','06','0301002'),
  ('Sukita 1LT','resale','22021000','5405','500','06','06','0301001'),
  ('Suco de manga','own','22029900','5101','102','99','99','1711200'),
  ('Suco de goiaba','own','22029900','5101','102','99','99','1711200'),
  ('Suco de cajá','own','22029900','5101','102','99','99','1711200'),
  ('Suco de maracujá','own','22029900','5101','102','99','99','1711200'),
  ('Água','resale','22011000','5405','500','06','06','0300504'),
  ('Água com gás','resale','22011000','5405','500','06','06','0300504'),
  ('Coca-Cola 1 L','resale','22021000','5405','500','06','06','0301001'),
  ('Coca-Cola 350 ml','resale','22021000','5405','500','06','06','0301002'),
  ('Guaraná 1LT','resale','22021000','5405','500','06','06','0301001'),
  ('Guaraná 350 ml','resale','22021000','5405','500','06','06','0301002'),
  ('H2O limão 500 ml','resale','22021000','5405','500','06','06','0301001'),
  ('mini guarana','resale','22021000','5405','500','06','06','0301001'),
  ('Pepsi 1 L','resale','22021000','5405','500','06','06','0301001'),
  ('Connec Burguer','own','16025000','5101','102','99','99','1707906'),
  ('Marmita com churrasco','own','21069090','5101','102','99','99',NULL::text)
 ) AS v(name,supply,ncm,cfop,csosn,pis,cofins,cest) LOOP
   SELECT coalesce(jsonb_agg(p),'[]'::jsonb) INTO candidates
     FROM jsonb_array_elements(coalesce(snapshot->'products','[]'::jsonb)) p
     WHERE lower(regexp_replace(trim(p->>'name'),'[[:space:]]+',' ','g'))=lower(regexp_replace(trim(entry.name),'[[:space:]]+',' ','g'))
     AND nullif(p->>'id','') IS NOT NULL;
   IF jsonb_array_length(candidates)<>1 THEN
     unmatched:=unmatched||jsonb_build_array(jsonb_build_object('name',entry.name,'reason',CASE WHEN jsonb_array_length(candidates)=0 THEN 'Não encontrado' ELSE 'Nome duplicado' END));
     CONTINUE;
   END IF;
   prod:=candidates->0;
   IF (SELECT count(*) FROM jsonb_array_elements(snapshot->'products') p WHERE p->>'id'=prod->>'id')<>1 THEN
     unmatched:=unmatched||jsonb_build_array(jsonb_build_object('name',entry.name,'reason','ID duplicado')); CONTINUE;
   END IF;
   SELECT * INTO old_profile FROM public.product_fiscal_profiles WHERE product_id=prod->>'id' FOR UPDATE;
   vstatus:='validated';
   IF entry.supply='resale' AND (old_profile.product_id IS NULL OR coalesce(old_profile.origin,'') !~ '^[0-8]$' OR (old_profile.status='pending' AND old_profile.notes LIKE '%Confirmar origem do produto de revenda.%')) THEN
     vstatus:='pending'; pending:=pending||jsonb_build_array(entry.name);
   END IF;
   IF old_profile.product_id IS NOT NULL AND
      (old_profile.product_name,old_profile.supply_type,old_profile.ncm,old_profile.cfop,old_profile.csosn,old_profile.pis_cst,old_profile.cofins_cst,old_profile.cest,old_profile.status)
      IS NOT DISTINCT FROM (prod->>'name',entry.supply,entry.ncm,entry.cfop,entry.csosn,entry.pis,entry.cofins,entry.cest,vstatus) THEN
      applied:=applied+1; CONTINUE;
   END IF;
   INSERT INTO public.product_fiscal_profiles(product_id,product_name,supply_type,ncm,cfop,csosn,pis_cst,cofins_cst,cest,origin,status,notes,updated_by,updated_by_name)
     VALUES(prod->>'id',prod->>'name',entry.supply,entry.ncm,entry.cfop,entry.csosn,entry.pis,entry.cofins,entry.cest,
     coalesce(old_profile.origin,'0'),vstatus,
     CASE WHEN vstatus='pending' THEN 'Códigos do contador informados pelo titular em 23/12/2026. Confirmar origem do produto de revenda.' ELSE 'Códigos aprovados pelo contador segundo confirmação do titular em 23/12/2026.' END,
     uid,actor)
     ON CONFLICT(product_id) DO UPDATE SET product_name=excluded.product_name,supply_type=excluded.supply_type,ncm=excluded.ncm,
     cfop=excluded.cfop,csosn=excluded.csosn,pis_cst=excluded.pis_cst,cofins_cst=excluded.cofins_cst,cest=excluded.cest,
     origin=excluded.origin,status=excluded.status,notes=excluded.notes,updated_at=now(),updated_by=uid,updated_by_name=actor
     RETURNING * INTO new_profile;
   INSERT INTO public.product_fiscal_history(product_id,before,after,reason,actor,actor_name)
     VALUES(new_profile.product_id,CASE WHEN old_profile.product_id IS NULL THEN NULL ELSE to_jsonb(old_profile) END,to_jsonb(new_profile),
     'Tabela fiscal aprovada pelo contador conforme confirmação do titular; vínculo por nome único. 23/12/2026.',uid,actor);
   applied:=applied+1;
 END LOOP;
 -- Tax-only sandwich component: never create a commercial or inventory SKU.
 SELECT * INTO old_profile FROM public.product_fiscal_profiles WHERE product_id='fiscal-component-ultrakids-sanduiche' FOR UPDATE;
 IF old_profile.product_id IS NULL THEN
   INSERT INTO public.product_fiscal_profiles(product_id,product_name,supply_type,ncm,cfop,csosn,pis_cst,cofins_cst,cest,origin,status,notes,updated_by,updated_by_name)
     VALUES('fiscal-component-ultrakids-sanduiche','Sanduíche UltraKids','own','16025000','5101','102','99','99','1707906','0','validated',
       'Componente fiscal interno do UltraKids, blend bovino. Rateio confirmado pelo titular: R$ 19,97 sanduíche e R$ 10,00 fritas.',uid,actor)
     RETURNING * INTO new_profile;
   INSERT INTO public.product_fiscal_history(product_id,before,after,reason,actor,actor_name)
     VALUES(new_profile.product_id,NULL,to_jsonb(new_profile),'Composição UltraKids autorizada pelo titular. 23/12/2026.',uid,actor);
 END IF;
 RETURN jsonb_build_object('matched',applied,'expected',62,'unmatched',unmatched,'pendingOrigin',pending);
END $$;
REVOKE ALL ON FUNCTION public.apply_ultrabrasa_fiscal_20261223() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_ultrabrasa_fiscal_20261223() TO authenticated;
