CREATE OR REPLACE FUNCTION public.pay_pdv_split(p_order text, p_payments jsonb, p_discount numeric, p_extra numeric, p_mark_ready boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE snapshot jsonb; target jsonb; methods jsonb; paid numeric; split_sum numeric; first_method text; p jsonb; cleaned jsonb := '[]'::jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF jsonb_typeof(p_payments)<>'array' OR jsonb_array_length(p_payments)<2 OR jsonb_array_length(p_payments)>4 THEN RAISE EXCEPTION 'Informe de 2 a 4 formas de pagamento'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 methods=coalesce(snapshot->'settings'->'paymentMethods','[]'::jsonb);
 FOR p IN SELECT * FROM jsonb_array_elements(p_payments) LOOP
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(methods) m WHERE m=p->>'method') THEN RAISE EXCEPTION 'Forma de pagamento inválida'; END IF;
  IF (p->>'amount') IS NULL OR (p->>'amount')::numeric<=0 THEN RAISE EXCEPTION 'Informe um valor maior que zero em cada forma'; END IF;
  cleaned=cleaned||jsonb_build_array(jsonb_build_object('method',p->>'method','amount',round((p->>'amount')::numeric,2),'courierId',NULL));
 END LOOP;
 first_method=p_payments->0->>'method';
 SELECT coalesce(sum((x->>'amount')::numeric),0) INTO split_sum FROM jsonb_array_elements(cleaned) x;
 PERFORM public.pay_pdv_adjusted(p_order,first_method,p_discount,p_extra,p_mark_ready);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=p_order;
 SELECT coalesce(sum((x->>'amount')::numeric),0) INTO paid FROM jsonb_array_elements(target->'payments') x;
 IF abs(paid-split_sum)>0.009 THEN RAISE EXCEPTION 'A soma das formas (R$ %) precisa ser igual ao total (R$ %)', to_char(split_sum,'FM999990.00'), to_char(paid,'FM999990.00'); END IF;
 target=target||jsonb_build_object('payments',cleaned);
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=p_order THEN target ELSE o END)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
END $$;
REVOKE EXECUTE ON FUNCTION public.pay_pdv_split(text,jsonb,numeric,numeric,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pay_pdv_split(text,jsonb,numeric,numeric,boolean) TO authenticated, service_role;