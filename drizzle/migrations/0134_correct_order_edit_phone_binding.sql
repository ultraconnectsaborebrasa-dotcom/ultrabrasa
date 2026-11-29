CREATE OR REPLACE FUNCTION public.update_pdv_open_order_details(order_id text,input_items jsonb,order_note text,details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE result jsonb; snapshot jsonb; target jsonb; patched jsonb; input_delivery jsonb; v_phone text;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente o administrador ou o caixa pode editar a comanda'; END IF;
 IF jsonb_typeof(details) IS DISTINCT FROM 'object' OR length(coalesce(details->>'customer',''))>120 THEN RAISE EXCEPTION 'Dados do cliente inválidos'; END IF;
 v_phone=regexp_replace(coalesce(details->>'customerPhone',''),'[^0-9]','','g');
 IF v_phone<>'' AND length(v_phone) NOT IN (10,11,12,13) THEN RAISE EXCEPTION 'WhatsApp inválido'; END IF;
 result=public.update_pdv_open_order(order_id,input_items,order_note);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=update_pdv_open_order_details.order_id;
 patched=target||jsonb_build_object('customer',trim(coalesce(details->>'customer','')),'customerPhone',v_phone);
 IF target->>'type'='Delivery' THEN
  input_delivery=details->'delivery';
  PERFORM public.validate_delivery_input(input_delivery);
  patched=patched||jsonb_build_object('delivery',input_delivery);
 END IF;
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=update_pdv_open_order_details.order_id THEN patched ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 UPDATE public.delivery_orders SET customer=patched->>'customer',phone=v_phone WHERE delivery_orders.order_id=update_pdv_open_order_details.order_id;
 RETURN result||jsonb_build_object('customer',patched->>'customer','customerPhone',v_phone,'delivery',patched->'delivery');
END $fn$;