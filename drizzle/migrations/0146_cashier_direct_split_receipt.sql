CREATE OR REPLACE FUNCTION public.submit_pdv_cashier_split(request jsonb, p_payments jsonb, p_direct boolean DEFAULT true)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE result jsonb; existing jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Informe duas formas de pagamento'; END IF;
 IF jsonb_array_length(p_payments) <> 2 THEN RAISE EXCEPTION 'Informe duas formas de pagamento'; END IF;
 IF (p_payments->0->>'method') IS NOT DISTINCT FROM (p_payments->1->>'method') THEN RAISE EXCEPTION 'Escolha duas formas diferentes'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT o INTO existing FROM jsonb_array_elements(coalesce((SELECT data FROM public.pdv_state WHERE id=1)->'orders','[]')) o WHERE o->>'id'=request->>'id';
 IF existing IS NOT NULL THEN
  IF existing->>'sellerId' IS DISTINCT FROM auth.uid()::text THEN RAISE EXCEPTION 'Pedido inválido'; END IF;
  IF existing->>'paymentStatus' IS DISTINCT FROM 'pago' THEN RAISE EXCEPTION 'Pedido já cadastrado; use a baixa da comanda'; END IF;
  RETURN jsonb_build_object('id',existing->>'id','number',existing->'number','status',existing->>'status');
 END IF;
 result=public.submit_pdv_cashier_adjusted(request,NULL,false);
 PERFORM public.pay_pdv_split(request->>'id',p_payments,coalesce((request->>'discount')::numeric,0),coalesce((request->>'extraFee')::numeric,0),false);
 IF p_direct THEN result=public.submit_pdv_cashier_direct_paid(request,p_payments->0->>'method'); END IF;
 RETURN result||jsonb_build_object('id',request->>'id');
END $$;
REVOKE ALL ON FUNCTION public.submit_pdv_cashier_split(jsonb,jsonb,boolean) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_pdv_cashier_split(jsonb,jsonb,boolean) TO authenticated, service_role;