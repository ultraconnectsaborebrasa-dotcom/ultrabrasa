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
DO $block$
DECLARE definition text;
BEGIN
 definition=pg_get_functiondef('public.read_pdv_cashier()'::regprocedure);
 IF position('''invoice'',o->''invoice''' in definition)=0 THEN
  definition=replace(definition,'''customerPhone'',o->>''customerPhone'',','''customerPhone'',o->>''customerPhone'',''invoice'',o->''invoice'',');
  IF position('''invoice'',o->''invoice''' in definition)=0 THEN RAISE EXCEPTION 'Projection de comanda incompatível'; END IF;
  EXECUTE definition;
 END IF;
END $block$;