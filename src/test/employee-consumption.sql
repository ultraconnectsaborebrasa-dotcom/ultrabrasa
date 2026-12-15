-- Verificação isolada: toda a operação é desfeita ao final.
BEGIN;
DO $test$
DECLARE
 actor uuid;
 courier uuid := gen_random_uuid();
 first_order uuid := gen_random_uuid();
 second_order uuid := gen_random_uuid();
 first_entry uuid := gen_random_uuid();
 second_entry uuid := gen_random_uuid();
 product_id text := 'teste-hamburguer-funcionario';
 result jsonb;
 saved jsonb;
 deductions jsonb;
 cash_expected numeric;
 blocked boolean;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Teste requer administrador'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO public.delivery_couriers(id,name,phone,user_id) VALUES(courier,'Lucas teste','',actor);
 UPDATE public.pdv_state SET data=data||jsonb_build_object(
  'cash',jsonb_build_object('open',true,'openedAt',floor(extract(epoch FROM now())*1000),'initial',100,'moves','[]'::jsonb),
  'products',coalesce(data->'products','[]'::jsonb)||jsonb_build_array(jsonb_build_object('id',product_id,'name','Hambúrguer teste','category','Hambúrgueres','price',19.9,'cost',5,'stock',10,'minStock',0,'favorite',false,'active',true))
 ),revision=revision+1 WHERE id=1;

 result=public.submit_pdv_cashier_employee(jsonb_build_object(
  'id',first_order,'source','desktop','type','Balcão','customer','Consumo Lucas','customerPhone','','promotionConsent',false,
  'note','','discount',0,'extraFee',0,'items',jsonb_build_array(jsonb_build_object('productId',product_id,'qty',2,'note',''))
 ), 'courier:'||courier,first_entry);
 IF result->>'status'<>'retirado' THEN RAISE EXCEPTION 'Venda direta não finalizou'; END IF;
 SELECT o INTO saved FROM public.pdv_state s,jsonb_array_elements(s.data->'orders') o WHERE s.id=1 AND o->>'id'=first_order::text;
 IF (saved->'payments'->0->>'amount')::numeric<>39.8 OR saved->'payments'->0->>'method'<>'Descontar de funcionário' OR saved->'payments'->0 ? 'courierId' THEN RAISE EXCEPTION 'Pagamento de funcionário incorreto ou atribuído ao entregador'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.team_settlement_entries e WHERE e.id=first_entry AND e.order_id=first_order::text AND e.courier_id=courier AND e.amount=39.8 AND e.description LIKE '%2× Hambúrguer teste%') THEN RAISE EXCEPTION 'Débito de R$ 39,80 não encontrado'; END IF;
 SELECT 100+coalesce(sum((p->>'amount')::numeric) FILTER(WHERE p->>'method'='Dinheiro'),0) INTO cash_expected FROM jsonb_array_elements(saved->'payments') p;
 IF cash_expected<>100 THEN RAISE EXCEPTION 'Consumo entrou no dinheiro da gaveta'; END IF;

 result=public.submit_pdv_cashier_employee(jsonb_build_object(
  'id',first_order,'source','desktop','type','Balcão','customer','Consumo Lucas','customerPhone','','promotionConsent',false,
  'note','','discount',0,'extraFee',0,'items',jsonb_build_array(jsonb_build_object('productId',product_id,'qty',2,'note',''))
 ), 'courier:'||courier,first_entry);
 IF (SELECT count(*) FROM public.team_settlement_entries WHERE order_id=first_order::text)<>1 THEN RAISE EXCEPTION 'Tentativa repetida duplicou o débito'; END IF;
 PERFORM public.pay_pdv_employee_consumption(first_order::text,'courier:'||courier,first_entry,0,0,false);

 deductions=public.read_courier_deductions(courier,date_trunc('month',now())::date);
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(deductions) d WHERE d->>'id'=first_entry::text AND d->>'source'='sale' AND (d->>'amount')::numeric=39.8) THEN RAISE EXCEPTION 'Consumo não apareceu na planilha do entregador'; END IF;

 PERFORM public.submit_pdv_operator_with_contact(jsonb_build_object(
  'id',second_order,'source','desktop','type','Balcão','customer','Consumo existente','customerPhone','','promotionConsent',false,
  'note','','discount',0,'extraFee',0,'items',jsonb_build_array(jsonb_build_object('productId',product_id,'qty',2,'note',''))
 ));
 result=public.pay_pdv_employee_consumption(second_order::text,'courier:'||courier,second_entry,0,0,true);
 IF (result->>'total')::numeric<>39.8 OR result->>'status'<>'retirado' THEN RAISE EXCEPTION 'Baixa de comanda existente incorreta'; END IF;

 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 blocked=false;
 BEGIN PERFORM public.pay_pdv_employee_consumption(second_order::text,'courier:'||courier,gen_random_uuid(),0,0,false); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Usuário sem função conseguiu lançar consumo'; END IF;
END $test$;
ROLLBACK;
