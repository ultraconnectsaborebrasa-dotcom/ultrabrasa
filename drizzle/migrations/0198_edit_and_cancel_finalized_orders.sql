CREATE OR REPLACE FUNCTION public.edit_pdv_paid_order(order_id text, input_items jsonb, order_note text, details jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
 snapshot jsonb; target jsonb; item jsonb; previous jsonb; prod jsonb; products jsonb;
 new_items jsonb := '[]'::jsonb; product_id text; q integer; old_qty integer; new_qty integer;
 available numeric; new_subtotal numeric := 0; service_amount numeric := 0;
 item_price numeric; item_name text; item_uid text; assigned_courier uuid;
 stock_row public.courier_marmita_stock; reserved integer; new_marmitas integer;
  patched jsonb; paid numeric; new_total numeric; v_phone text; actor_name text;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente o administrador ou o caixa pode editar a comanda'; END IF;
 IF jsonb_typeof(input_items) IS DISTINCT FROM 'array' OR jsonb_array_length(input_items)<1 OR jsonb_array_length(input_items)>50 THEN RAISE EXCEPTION 'A comanda precisa ter entre 1 e 50 itens'; END IF;
 IF length(coalesce(order_note,''))>1000 THEN RAISE EXCEPTION 'Observação geral muito longa'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o WHERE o->>'id'=edit_pdv_paid_order.order_id;
 IF target IS NULL OR target->>'status' NOT IN ('aberta','cozinha','pronto','entrega','entregue','retirado','pago') THEN RAISE EXCEPTION 'Comanda não está aberta para edição'; END IF;
 IF coalesce((target->'invoice'->>'issued')::boolean,false) OR EXISTS(SELECT 1 FROM public.order_fiscal_issues f WHERE f.order_id=edit_pdv_paid_order.order_id AND f.environment=1 AND f.status IN ('sending','uncertain','authorized')) THEN RAISE EXCEPTION 'Consulte ou regularize a nota fiscal de produção antes de editar esta venda'; END IF;
 IF jsonb_typeof(details) IS DISTINCT FROM 'object' OR length(coalesce(details->>'customer',''))>120 THEN RAISE EXCEPTION 'Dados do cliente inválidos'; END IF;
 v_phone=regexp_replace(coalesce(details->>'customerPhone',''),'[^0-9]','','g');
 IF v_phone<>'' AND length(v_phone) NOT IN (10,11,12,13) THEN RAISE EXCEPTION 'WhatsApp inválido'; END IF;
 IF target->>'type'='Delivery' THEN PERFORM public.validate_delivery_input(details->'delivery'); END IF;
 products=snapshot->'products';
 FOR item IN SELECT value FROM jsonb_array_elements(input_items) LOOP
  q := (item->>'qty')::integer;
  IF q IS NULL OR q<1 OR q>99 OR length(coalesce(item->>'note',''))>200 THEN RAISE EXCEPTION 'Quantidade ou observação inválida'; END IF;
  previous=NULL;
  SELECT old INTO previous FROM jsonb_array_elements(target->'items') old WHERE nullif(item->>'uid','') IS NOT NULL AND old->>'uid'=item->>'uid' LIMIT 1;
  IF previous IS NOT NULL THEN
   product_id=previous->>'productId'; item_price=(previous->>'price')::numeric; item_name=previous->>'name'; item_uid=previous->>'uid';
   SELECT p INTO prod FROM jsonb_array_elements(products) p WHERE p->>'id'=product_id;
  ELSE
   product_id=item->>'productId';
   SELECT p INTO prod FROM jsonb_array_elements(products) p WHERE p->>'id'=product_id AND coalesce((p->>'active')::boolean,true);
   IF prod IS NULL OR coalesce((prod->>'price')::numeric,0)<=0 THEN RAISE EXCEPTION 'Produto indisponível'; END IF;
   item_price=(prod->>'price')::numeric; item_name=prod->>'name'; item_uid=substr(gen_random_uuid()::text,1,8);
  END IF;
  IF product_id IS NULL OR product_id='' THEN RAISE EXCEPTION 'Produto sem cadastro'; END IF;
  new_items=new_items||jsonb_build_array(jsonb_build_object('uid',item_uid,'productId',product_id,'name',item_name,'price',item_price,'qty',q,'note',coalesce(item->>'note','')));
  new_subtotal=new_subtotal+item_price*q;
 END LOOP;
 FOR product_id IN SELECT DISTINCT value->>'productId' FROM (SELECT value FROM jsonb_array_elements(target->'items') UNION ALL SELECT value FROM jsonb_array_elements(new_items)) all_items LOOP
  SELECT coalesce(sum((old->>'qty')::integer),0) INTO old_qty FROM jsonb_array_elements(target->'items') old WHERE old->>'productId'=product_id;
  SELECT coalesce(sum((new_item->>'qty')::integer),0) INTO new_qty FROM jsonb_array_elements(new_items) new_item WHERE new_item->>'productId'=product_id;
  SELECT p INTO prod FROM jsonb_array_elements(products) p WHERE p->>'id'=product_id;
  IF prod IS NOT NULL AND prod->>'stock' IS NOT NULL AND old_qty<>new_qty THEN
   available=(prod->>'stock')::numeric+old_qty;
   IF new_qty>available THEN RAISE EXCEPTION 'Estoque insuficiente: %. Disponível nesta edição: %',prod->>'name',greatest(0,available); END IF;
   SELECT jsonb_agg(CASE WHEN p->>'id'=product_id AND p->'stock' IS NOT NULL THEN jsonb_set(p,'{stock}',to_jsonb(available-new_qty)) ELSE p END) INTO products FROM jsonb_array_elements(products) p;
  END IF;
 END LOOP;
 IF coalesce((target->>'serviceFee')::boolean,false) THEN service_amount=round(new_subtotal*coalesce((snapshot->'settings'->>'serviceFeePct')::numeric,0))/100; END IF;

 IF EXISTS(SELECT 1 FROM public.courier_direct_sales d WHERE d.order_id=edit_pdv_paid_order.order_id) AND new_items IS DISTINCT FROM target->'items' THEN
  IF (SELECT coalesce(sum((i->>'qty')::integer),0) FROM jsonb_array_elements(new_items) i) IS DISTINCT FROM (SELECT coalesce(sum((i->>'qty')::integer),0) FROM jsonb_array_elements(target->'items') i)
     OR (SELECT jsonb_agg(i->>'productId' ORDER BY i->>'productId') FROM jsonb_array_elements(new_items) i) IS DISTINCT FROM (SELECT jsonb_agg(i->>'productId' ORDER BY i->>'productId') FROM jsonb_array_elements(target->'items') i) THEN
   RAISE EXCEPTION 'Venda direta do entregador: itens e quantidades estão vinculados ao estoque e ao acerto';
  END IF;
 END IF;
 SELECT coalesce(sum((x->>'amount')::numeric),0) INTO paid FROM jsonb_array_elements(coalesce(target->'payments','[]')) x;
 new_total=greatest(0,new_subtotal-coalesce((target->>'discount')::numeric,0)+coalesce((target->>'fee')::numeric,0)+service_amount);
 patched=target||jsonb_build_object('items',new_items,'note',coalesce(order_note,''),'serviceAmount',service_amount,'customer',trim(coalesce(details->>'customer','')),'customerPhone',v_phone);
 IF target->>'type'='Delivery' THEN patched=patched||jsonb_build_object('delivery',details->'delivery'); END IF;
 IF jsonb_array_length(coalesce(target->'payments','[]'))>0 OR target->>'paymentStatus'='pago' THEN
  patched=(patched-'balanceDue'-'refundDue')||jsonb_build_object('paymentStatus',CASE WHEN new_total>paid+0.009 THEN 'pendente' ELSE 'pago' END);
  IF new_total>paid+0.009 THEN patched=patched||jsonb_build_object('balanceDue',round(new_total-paid,2)); END IF;
  IF paid>new_total+0.009 THEN patched=patched||jsonb_build_object('refundDue',round(paid-new_total,2)); END IF;
 END IF;
 SELECT display_name INTO actor_name FROM public.profiles WHERE id=auth.uid();
 IF (patched-'editAudit') IS NOT DISTINCT FROM (target-'editAudit') THEN RETURN jsonb_build_object('orderId',order_id,'balanceDue',coalesce((target->>'balanceDue')::numeric,0),'refundDue',coalesce((target->>'refundDue')::numeric,0)); END IF;
 patched=patched||jsonb_build_object('editAudit',coalesce(target->'editAudit','[]')||jsonb_build_array(jsonb_build_object('at',floor(extract(epoch FROM now())*1000),'by',auth.uid(),'byName',actor_name,'before',target-'editAudit','after',patched-'editAudit')));
 snapshot=jsonb_set(snapshot,'{products}',products);
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=edit_pdv_paid_order.order_id THEN patched ELSE o END ORDER BY ord)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') WITH ORDINALITY t(o,ord);
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 UPDATE public.delivery_orders SET customer=patched->>'customer',phone=v_phone WHERE delivery_orders.order_id=edit_pdv_paid_order.order_id;

 SELECT coalesce(r.courier_id,d.assigned_courier_id) INTO assigned_courier FROM public.delivery_orders d LEFT JOIN public.delivery_routes r ON r.id=d.route_id WHERE d.order_id=edit_pdv_paid_order.order_id AND d.status NOT IN ('Entregue','Cancelado');
 new_marmitas=public.delivery_marmita_quantity(edit_pdv_paid_order.order_id);
 IF assigned_courier IS NOT NULL AND new_marmitas>0 THEN
  SELECT s.* INTO stock_row FROM public.courier_marmita_stock s WHERE s.courier_id=assigned_courier FOR UPDATE;
  IF stock_row.courier_id IS NULL THEN RAISE EXCEPTION 'Registre a carga do entregador antes de editar as marmitas desta entrega'; END IF;
  SELECT coalesce(sum(public.delivery_marmita_quantity(d.order_id)),0)::integer INTO reserved FROM public.delivery_orders d LEFT JOIN public.delivery_routes r ON r.id=d.route_id WHERE d.status NOT IN ('Entregue','Cancelado') AND coalesce(r.courier_id,d.assigned_courier_id)=assigned_courier;
  IF reserved>stock_row.remaining_quantity THEN RAISE EXCEPTION 'Marmitas insuficientes na carga do entregador: % disponível(is) e % reservada(s)',stock_row.remaining_quantity,reserved; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(new_items) i WHERE position('marmita' in lower(coalesce(i.value->>'name','')))>0 AND NOT(CASE WHEN i.value->>'productId' IS NOT NULL THEN i.value->>'productId'=stock_row.product_id ELSE lower(trim(i.value->>'name'))=lower(trim(stock_row.product_name)) END)) THEN RAISE EXCEPTION 'A carga atual de % não é compatível com as marmitas editadas',stock_row.product_name; END IF;
 END IF;
 RETURN jsonb_build_object('orderId',order_id,'number',target->'number','items',new_items,'note',coalesce(order_note,''),'serviceAmount',service_amount,'paid',paid,'total',new_total,'balanceDue',greatest(0,round(new_total-paid,2)),'refundDue',greatest(0,round(paid-new_total,2)));
END $function$;
REVOKE ALL ON FUNCTION public.edit_pdv_paid_order(text,jsonb,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edit_pdv_paid_order(text,jsonb,text,jsonb) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.close_pdv_order(_id text, _reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE s jsonb; o jsonb; products jsonb; item jsonb; name text;
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF length(trim(coalesce(_reason,'')))<3 THEN RAISE EXCEPTION 'Informe o motivo do cancelamento'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019); SELECT data INTO s FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT value INTO o FROM jsonb_array_elements(s->'orders') WHERE value->>'id'=_id;
 IF o IS NULL THEN RAISE EXCEPTION 'Pedido não encontrado'; END IF; IF o->>'status'='cancelado' THEN RETURN; END IF;
 IF coalesce((o->'invoice'->>'issued')::boolean,false) OR EXISTS(SELECT 1 FROM public.order_fiscal_issues f WHERE f.order_id=_id AND f.environment=1 AND f.status IN ('sending','uncertain','authorized')) THEN RAISE EXCEPTION 'Consulte ou regularize a nota fiscal de produção antes de cancelar esta venda'; END IF;
 IF EXISTS(SELECT 1 FROM public.courier_direct_sales d WHERE d.order_id=_id) THEN RAISE EXCEPTION 'Venda direta do entregador está vinculada à carga e ao acerto; cancelamento exige regularizar esse lançamento'; END IF;
 products=s->'products';
 FOR item IN SELECT value FROM jsonb_array_elements(o->'items') LOOP
 SELECT jsonb_agg(CASE WHEN p->>'id'=item->>'productId' AND p->>'stock' IS NOT NULL THEN jsonb_set(p,'{stock}',to_jsonb((p->>'stock')::numeric+(item->>'qty')::numeric)) ELSE p END) INTO products FROM jsonb_array_elements(products) p;
 END LOOP;
 SELECT display_name INTO name FROM public.profiles WHERE id=auth.uid();
 UPDATE public.pdv_state SET data=jsonb_set(jsonb_set(s,'{products}',products),'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=_id THEN value||jsonb_build_object('status','cancelado','closedReason',trim(_reason),'closedAt',floor(extract(epoch FROM now())*1000),'closedBy',auth.uid(),'closedByName',name,'paymentResolutionRequired',jsonb_array_length(coalesce(value->'payments','[]'))>0) ELSE value END) FROM jsonb_array_elements(s->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
END $function$;
REVOKE ALL ON FUNCTION public.close_pdv_order(text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.close_pdv_order(text,text) TO authenticated,service_role;
