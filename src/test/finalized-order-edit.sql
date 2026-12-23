-- All fixtures and side effects roll back inside the exception block.
DO $test$
DECLARE actor uuid; stage text; result jsonb; saved jsonb; original jsonb; blocked boolean; stock numeric;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test requires admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 UPDATE public.pdv_state SET data=jsonb_set(data,'{products}',data->'products'||'[{"id":"verify-final-product","name":"Produto teste final","price":10,"stock":10,"active":true}]'),revision=revision+1 WHERE id=1;
 FOREACH stage IN ARRAY ARRAY['entrega','entregue','retirado','pago'] LOOP
  original=jsonb_build_object('id','verify-final-'||stage,'number',999998,'type','Balcão','status',stage,'paymentStatus','pago','customer','Teste','customerPhone','','createdAt',floor(extract(epoch FROM now())*1000),'paidAt',floor(extract(epoch FROM now())*1000),'cashierId',actor,'payments',jsonb_build_array(jsonb_build_object('method','Pix','amount',20,'at',123,'by',actor,'byName','Equipe')),'items','[{"uid":"verify-item","productId":"verify-final-product","name":"Produto teste final","qty":2,"price":10,"note":""}]'::jsonb);
  UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',data->'orders'||jsonb_build_array(original)),revision=revision+1 WHERE id=1;
  SELECT o INTO original FROM public.pdv_state,jsonb_array_elements(data->'orders') o WHERE o->>'id'='verify-final-'||stage;
  result=public.edit_pdv_paid_order('verify-final-'||stage,'[{"uid":"verify-item","productId":"verify-final-product","qty":3,"note":"Novo"}]','Corrigido','{"customer":"Nome corrigido","customerPhone":""}');
  SELECT o INTO saved FROM public.pdv_state,jsonb_array_elements(data->'orders') o WHERE o->>'id'='verify-final-'||stage;
  IF saved->>'status'<>stage OR saved->'payments' IS DISTINCT FROM original->'payments' OR saved->'paidAt' IS DISTINCT FROM original->'paidAt' THEN RAISE EXCEPTION 'Payment/stage lost: %',stage; END IF;
  IF (result->>'balanceDue')::numeric<>10 OR saved->>'paymentStatus'<>'pendente' OR jsonb_array_length(saved->'editAudit')<>1 THEN RAISE EXCEPTION 'Balance or audit wrong: %',stage; END IF;
  SELECT (p->>'stock')::numeric INTO stock FROM public.pdv_state,jsonb_array_elements(data->'products') p WHERE p->>'id'='verify-final-product';
  IF stock<>9 THEN RAISE EXCEPTION 'Stock wrong after addition: %',stock; END IF;
  result=public.edit_pdv_paid_order('verify-final-'||stage,'[{"uid":"verify-item","productId":"verify-final-product","qty":1,"note":""}]','','{"customer":"Nome corrigido","customerPhone":""}');
  IF (result->>'refundDue')::numeric<>10 THEN RAISE EXCEPTION 'Refund difference wrong'; END IF;
  PERFORM public.close_pdv_order('verify-final-'||stage,'Cancelamento teste');
  PERFORM public.close_pdv_order('verify-final-'||stage,'Cancelamento repetido');
  SELECT o INTO saved FROM public.pdv_state,jsonb_array_elements(data->'orders') o WHERE o->>'id'='verify-final-'||stage;
  SELECT (p->>'stock')::numeric INTO stock FROM public.pdv_state,jsonb_array_elements(data->'products') p WHERE p->>'id'='verify-final-product';
  IF stock<>12 OR saved->>'status'<>'cancelado' OR saved->'payments' IS DISTINCT FROM original->'payments' OR saved->>'closedReason'<>'Cancelamento teste' OR saved->>'closedBy'<>actor::text THEN RAISE EXCEPTION 'Cancellation lost history or repeated stock: %',stage; END IF;
  blocked=false;
  BEGIN PERFORM public.edit_pdv_paid_order('verify-final-'||stage,'[{"uid":"verify-item","qty":1}]','','{}'); EXCEPTION WHEN OTHERS THEN blocked=true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Cancelled order editable'; END IF;
  UPDATE public.pdv_state SET data=jsonb_set(data,'{products}',(SELECT jsonb_agg(CASE WHEN p->>'id'='verify-final-product' THEN jsonb_set(p,'{stock}','10') ELSE p END) FROM jsonb_array_elements(data->'products') p)),revision=revision+1 WHERE id=1;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub','',true);
 blocked=false;
 BEGIN PERFORM public.edit_pdv_paid_order('verify-final-pago','[{"uid":"verify-item","qty":1}]','','{}'); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unauthorized edit allowed'; END IF;
 blocked=false;
 BEGIN PERFORM public.close_pdv_order('verify-final-pago','Sem permissão'); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Unauthorized cancel allowed'; END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001',MESSAGE='Tests complete, revert fixtures';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'Finalized order tests passed: four stages, payments, differences, stock, audit, idempotent cancellation, cancelled and unauthorized guards; fixtures reverted';
END $test$;
