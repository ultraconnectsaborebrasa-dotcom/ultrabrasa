ALTER TABLE public.team_settlement_entries ADD COLUMN IF NOT EXISTS order_id text;
CREATE UNIQUE INDEX IF NOT EXISTS team_settlement_entries_order_unique ON public.team_settlement_entries(order_id) WHERE order_id IS NOT NULL;
COMMENT ON COLUMN public.team_settlement_entries.order_id IS 'Comanda quitada como consumo do funcionário; um lançamento por comanda.';

CREATE OR REPLACE FUNCTION public.read_team_consumption_people()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão para consultar a equipe'; END IF;
 RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('key',x.key,'name',x.name,'label',x.label) ORDER BY x.name) FROM (
  SELECT 'courier:'||c.id AS key,c.name,'Entregador'::text AS label FROM public.delivery_couriers c WHERE c.deleted_at IS NULL
  UNION ALL
  SELECT 'staff:'||p.id,p.display_name,CASE WHEN EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='cashier') THEN 'Caixa' ELSE 'Atendente' END
  FROM public.profiles p
  WHERE EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role IN ('operator','cashier'))
   AND NOT EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.user_id=p.id AND c.deleted_at IS NULL)
 ) x),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.read_team_consumption_people() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_team_consumption_people() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.pay_pdv_employee_consumption(p_order text,p_person text,p_entry uuid,p_discount numeric,p_extra numeric,p_mark_ready boolean DEFAULT false)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE snapshot jsonb; target jsonb; updated jsonb; existing_entry public.team_settlement_entries;
 cid uuid; pid uuid; pname text; actor_name text; subtotal numeric; base_fee numeric; total numeric;
 new_status text; description text; paid_at bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Somente Administrador ou Caixa pode lançar consumo de funcionário'; END IF;
 IF p_order IS NULL OR p_entry IS NULL OR p_mark_ready IS NULL OR p_discount IS NULL OR p_extra IS NULL OR p_discount::text IN ('NaN','Infinity','-Infinity') OR p_extra::text IN ('NaN','Infinity','-Infinity') OR p_discount<0 OR p_extra<0 THEN RAISE EXCEPTION 'Confira a comanda, o funcionário e os valores'; END IF;
 IF p_person LIKE 'courier:%' THEN
  cid=substring(p_person FROM 9)::uuid;
  SELECT name INTO pname FROM public.delivery_couriers WHERE id=cid AND deleted_at IS NULL;
 ELSIF p_person LIKE 'staff:%' THEN
  pid=substring(p_person FROM 7)::uuid;
  SELECT display_name INTO pname FROM public.profiles p WHERE p.id=pid AND EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role IN ('operator','cashier')) AND NOT EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.user_id=p.id AND c.deleted_at IS NULL);
 ELSE RAISE EXCEPTION 'Funcionário inválido'; END IF;
 IF pname IS NULL THEN RAISE EXCEPTION 'Funcionário não encontrado ou sem acesso de atendimento'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT * INTO existing_entry FROM public.team_settlement_entries WHERE id=p_entry FOR UPDATE;
 IF existing_entry.id IS NOT NULL AND (existing_entry.order_id IS DISTINCT FROM p_order OR (CASE WHEN existing_entry.courier_id IS NOT NULL THEN 'courier:'||existing_entry.courier_id ELSE 'staff:'||existing_entry.profile_id END) IS DISTINCT FROM p_person) THEN RAISE EXCEPTION 'Este lançamento já pertence a outra comanda ou funcionário'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO target FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'id'=p_order;
 IF target IS NULL THEN RAISE EXCEPTION 'Comanda não encontrada'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(target->'payments','[]'::jsonb)) p WHERE p->>'settlementId'=p_entry::text) THEN
  IF existing_entry.id IS NULL OR target->'employeeConsumption'->>'employeeKey' IS DISTINCT FROM p_person OR coalesce((target->>'discount')::numeric,0) IS DISTINCT FROM round(p_discount,2) OR coalesce((target->>'extraFee')::numeric,0) IS DISTINCT FROM round(p_extra,2) THEN RAISE EXCEPTION 'A comanda já foi lançada com outros dados'; END IF;
  RETURN jsonb_build_object('id',p_order,'number',target->'number','status',target->>'status','total',existing_entry.amount,'settlementId',p_entry,'employeeName',pname);
 END IF;
 IF target->>'status'='cancelado' THEN RAISE EXCEPTION 'Pedido cancelado não pode ser lançado'; END IF;
 IF target->>'status'='pago' OR target->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(target->'payments','[]'::jsonb))>0 THEN RAISE EXCEPTION 'Pagamento já registrado para este pedido'; END IF;
 IF target->>'status' NOT IN ('aberta','cozinha','pronto','entrega','entregue','retirado') THEN RAISE EXCEPTION 'Comanda não disponível para recebimento'; END IF;
 IF EXISTS(SELECT 1 FROM public.team_settlement_entries e WHERE e.order_id=p_order) THEN RAISE EXCEPTION 'Esta comanda já possui um lançamento de funcionário'; END IF;
 SELECT coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0) INTO subtotal FROM jsonb_array_elements(target->'items') i;
 IF round(p_discount,2)>subtotal THEN RAISE EXCEPTION 'Desconto maior que o subtotal'; END IF;
 base_fee=coalesce((target->>'fee')::numeric,0)-coalesce((target->>'extraFee')::numeric,0);
 total=round(greatest(0,subtotal-round(p_discount,2)+base_fee+round(p_extra,2)+coalesce((target->>'serviceAmount')::numeric,0)),2);
 IF total<=0 OR total>9999999999 THEN RAISE EXCEPTION 'O consumo precisa ter valor maior que zero'; END IF;
 new_status=target->>'status';
 IF p_mark_ready AND new_status IN ('aberta','cozinha','pronto','pago') THEN new_status=CASE WHEN target->>'type'='Delivery' THEN 'pronto' ELSE 'retirado' END; END IF;
 paid_at=floor(extract(epoch FROM clock_timestamp())*1000);
 SELECT left('Comanda #'||coalesce(target->>'number','')||' · '||string_agg((i->>'qty')||'× '||coalesce(nullif(i->>'name',''),'Item'),', '),300) INTO description FROM jsonb_array_elements(target->'items') i;
 SELECT display_name INTO actor_name FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.team_settlement_entries(id,courier_id,profile_id,person_name,entry_date,kind,description,amount,created_by,order_id,audit)
 VALUES(p_entry,cid,pid,pname,(now() AT TIME ZONE 'America/Sao_Paulo')::date,'consumption',coalesce(description,'Consumo da comanda'),total,auth.uid(),p_order,jsonb_build_array(jsonb_build_object('action','created','at',now(),'actor',auth.uid(),'actor_name',actor_name,'amount',total,'order_id',p_order)));
 updated=target||jsonb_build_object('discount',round(p_discount,2),'extraFee',round(p_extra,2),'fee',base_fee+round(p_extra,2),'status',new_status,'paymentStatus','pago','paidAt',paid_at,'payments',jsonb_build_array(jsonb_build_object('method','Descontar de funcionário','amount',total,'origin','employee_consumption','settlementId',p_entry::text,'employeeKey',p_person,'employeeName',pname)),'employeeConsumption',jsonb_build_object('settlementId',p_entry::text,'employeeKey',p_person,'employeeName',pname,'amount',total),'cashierId',auth.uid()::text);
 IF coalesce((target->>'discount')::numeric,0)<>round(p_discount,2) OR coalesce((target->>'extraFee')::numeric,0)<>round(p_extra,2) THEN
  updated=updated||jsonb_build_object('valueAdjustments',coalesce(target->'valueAdjustments','[]'::jsonb)||jsonb_build_array(jsonb_build_object('actor',auth.uid(),'at',paid_at,'oldDiscount',target->'discount','oldExtra',target->'extraFee','discount',round(p_discount,2),'extra',round(p_extra,2))));
 END IF;
 UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN o->>'id'=p_order THEN updated ELSE o END) FROM jsonb_array_elements(snapshot->'orders') o)),revision=revision+1,updated_at=now() WHERE id=1;
 RETURN jsonb_build_object('id',p_order,'number',target->'number','status',new_status,'total',total,'settlementId',p_entry,'employeeName',pname);
END $fn$;
REVOKE ALL ON FUNCTION public.pay_pdv_employee_consumption(text,text,uuid,numeric,numeric,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pay_pdv_employee_consumption(text,text,uuid,numeric,numeric,boolean) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.submit_pdv_cashier_employee(request jsonb,p_person text,p_entry uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE result jsonb; payment jsonb; snapshot jsonb; existing jsonb; target_status text;
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF request->>'type' NOT IN ('Balcão','Mesa','Retirada','Delivery') OR request->>'type' IS NULL OR p_entry IS NULL THEN RAISE EXCEPTION 'Confira a venda e o funcionário'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO existing FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o WHERE o->>'id'=request->>'id';
 IF existing IS NOT NULL THEN
  IF existing->>'sellerId' IS DISTINCT FROM auth.uid()::text THEN RAISE EXCEPTION 'Pedido inválido'; END IF;
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(existing->'payments','[]'::jsonb)) p WHERE p->>'settlementId'=p_entry::text AND p->>'employeeKey'=p_person) THEN RAISE EXCEPTION 'Este pedido já foi registrado com outros dados'; END IF;
  RETURN jsonb_build_object('id',existing->>'id','number',existing->'number','status',existing->>'status','directSale',true);
 END IF;
 result=public.submit_pdv_operator_with_contact(request);
 payment=public.pay_pdv_employee_consumption(request->>'id',p_person,p_entry,coalesce((request->>'discount')::numeric,0),coalesce((request->>'extraFee')::numeric,0),false);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT o INTO existing FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o WHERE o->>'id'=request->>'id';
 IF existing IS NULL THEN RAISE EXCEPTION 'Não foi possível localizar o pedido criado'; END IF;
 target_status=CASE WHEN request->>'type'='Delivery' THEN 'pronto' ELSE 'retirado' END;
 IF existing->>'status'<>target_status THEN
  IF existing->>'status' NOT IN ('cozinha','pronto') THEN RAISE EXCEPTION 'Pedido não disponível para recebimento direto'; END IF;
  UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN o->>'id'=request->>'id' THEN o||jsonb_build_object('status',target_status) ELSE o END) FROM jsonb_array_elements(snapshot->'orders') o)),revision=revision+1,updated_at=now() WHERE id=1;
 END IF;
 RETURN coalesce(result,'{}'::jsonb)||jsonb_build_object('id',request->>'id','status',target_status,'directSale',true,'settlementId',p_entry,'employeeName',payment->>'employeeName');
END $fn$;
REVOKE ALL ON FUNCTION public.submit_pdv_cashier_employee(jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_pdv_cashier_employee(jsonb,text,uuid) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.read_courier_deductions(p_courier_id uuid,p_month date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE first_day date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador pode consultar os descontos'; END IF;
 IF p_courier_id IS NULL OR p_month IS NULL THEN RAISE EXCEPTION 'Selecione o entregador e o mês'; END IF;
 first_day=date_trunc('month',p_month)::date;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.entry_date DESC,d.created_at DESC) FROM (
  SELECT d.id,d.courier_id,d.entry_date,d.description,d.amount,d.created_at,d.created_by,d.created_by_name,d.cancelled_at,d.cancelled_by_name,d.cancel_reason,0::numeric AS settled_amount,'manual'::text AS source,NULL::text AS order_id
  FROM public.courier_deductions d WHERE d.courier_id=p_courier_id AND d.entry_date>=first_day AND d.entry_date<(first_day+interval '1 month')::date
  UNION ALL
  SELECT e.id,e.courier_id,e.entry_date,e.description,e.amount,e.created_at,e.created_by,p.display_name,CASE WHEN e.cancelled THEN e.updated_at ELSE NULL END,NULL::text,
   (SELECT a->>'reason' FROM jsonb_array_elements(e.audit) a WHERE a->>'action'='cancelled' ORDER BY a->>'at' DESC LIMIT 1),e.settled_amount,'sale'::text,e.order_id
  FROM public.team_settlement_entries e LEFT JOIN public.profiles p ON p.id=e.created_by
  WHERE e.courier_id=p_courier_id AND e.order_id IS NOT NULL AND e.kind='consumption' AND e.entry_date>=first_day AND e.entry_date<(first_day+interval '1 month')::date
 ) d),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.read_courier_deductions(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.read_courier_deductions(uuid,date) TO authenticated,service_role;
NOTIFY pgrst,'reload schema';