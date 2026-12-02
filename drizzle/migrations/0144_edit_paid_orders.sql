CREATE OR REPLACE FUNCTION public.edit_pdv_paid_order(order_id text,input_items jsonb,order_note text,details jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE snapshot jsonb; target jsonb; saved jsonb; result jsonb; paid numeric; new_total numeric; patched jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente o administrador ou o caixa pode editar a comanda'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=edit_pdv_paid_order.order_id;
 IF target IS NULL OR target->>'status' NOT IN ('aberta','cozinha','pronto') THEN RAISE EXCEPTION 'Comanda não está disponível para edição'; END IF;
 IF jsonb_array_length(coalesce(target->'payments','[]'::jsonb))=0 THEN
  RETURN public.update_pdv_open_order_details(order_id,input_items,order_note,details);
 END IF;
 saved=jsonb_build_object('payments',target->'payments','paidAt',target->'paidAt','cashierId',target->'cashierId');
 SELECT coalesce(sum((x->>'amount')::numeric),0) INTO paid FROM jsonb_array_elements(target->'payments') x;
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=edit_pdv_paid_order.order_id THEN (o-'payments'-'paymentStatus') ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot WHERE id=1;
 result=public.update_pdv_open_order_details(order_id,input_items,order_note,details);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=edit_pdv_paid_order.order_id;
 new_total=greatest(0,(SELECT coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0) FROM jsonb_array_elements(target->'items') i)-coalesce((target->>'discount')::numeric,0)+coalesce((target->>'fee')::numeric,0)+coalesce((target->>'serviceAmount')::numeric,0));
 patched=(target-'balanceDue'-'refundDue')||saved||jsonb_build_object('paymentStatus',CASE WHEN new_total>paid+0.009 THEN 'pendente' ELSE 'pago' END);
 IF new_total>paid+0.009 THEN patched=patched||jsonb_build_object('balanceDue',round(new_total-paid,2)); END IF;
 IF paid>new_total+0.009 THEN patched=patched||jsonb_build_object('refundDue',round(paid-new_total,2)); END IF;
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=edit_pdv_paid_order.order_id THEN patched ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 RETURN result||jsonb_build_object('paid',paid,'total',new_total,'balanceDue',greatest(0,round(new_total-paid,2)),'refundDue',greatest(0,round(paid-new_total,2)));
END $fn$;

CREATE OR REPLACE FUNCTION public.pay_pdv_balance(order_id text,payment_method text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE snapshot jsonb; target jsonb; due numeric;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=pay_pdv_balance.order_id;
 due=coalesce((target->>'balanceDue')::numeric,0);
 IF target IS NULL OR due<=0 OR target->>'status'='cancelado' THEN RAISE EXCEPTION 'Não há diferença a receber nesta comanda'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(snapshot->'settings'->'paymentMethods','[]'::jsonb)) m WHERE m=payment_method) THEN RAISE EXCEPTION 'Forma de pagamento inválida'; END IF;
 target=(target-'balanceDue')||jsonb_build_object('paymentStatus','pago','payments',coalesce(target->'payments','[]'::jsonb)||jsonb_build_array(jsonb_build_object('method',payment_method,'amount',due,'courierId',NULL)));
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=pay_pdv_balance.order_id THEN target ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
END $fn$;
REVOKE EXECUTE ON FUNCTION public.edit_pdv_paid_order(text,jsonb,text,jsonb), public.pay_pdv_balance(text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.edit_pdv_paid_order(text,jsonb,text,jsonb), public.pay_pdv_balance(text,text) TO authenticated, service_role;