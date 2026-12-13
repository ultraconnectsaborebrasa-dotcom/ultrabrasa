ALTER TABLE public.courier_time_entries DROP CONSTRAINT courier_time_entries_amount_check;
ALTER TABLE public.courier_time_entries ADD CONSTRAINT courier_time_entries_amount_range CHECK (amount >= 0 AND amount <= 100000);
ALTER TABLE public.courier_time_entries ADD COLUMN management_audit jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE OR REPLACE FUNCTION public.read_courier_month(p_courier_id uuid,p_month date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE first_day date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador pode consultar a planilha mensal'; END IF;
 IF p_month IS NULL OR p_courier_id IS NULL THEN RAISE EXCEPTION 'Selecione o entregador e o mês'; END IF;
 first_day=date_trunc('month',p_month)::date;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(t)||jsonb_build_object('courier_name',c.name) ORDER BY t.shift_date,t.entry_at) FROM public.courier_time_entries t JOIN public.delivery_couriers c ON c.id=t.courier_id WHERE t.courier_id=p_courier_id AND t.shift_date>=first_day AND t.shift_date<(first_day+interval '1 month')::date),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.read_courier_month(uuid,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_courier_month(uuid,date) TO authenticated;
CREATE OR REPLACE FUNCTION public.manage_courier_time(p_entry_id uuid,p_courier_id uuid,p_day date,p_shift text,p_entry_at timestamptz,p_exit_at timestamptz,p_amount numeric,p_paid_amount numeric,p_reason text,p_expected_updated_at timestamptz DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.courier_time_entries; c public.delivery_couriers; result_id uuid; who text; event jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador pode ajustar pagamentos e pontos'; END IF;
 IF p_reason IS NULL OR length(trim(p_reason))<3 OR length(p_reason)>500 THEN RAISE EXCEPTION 'Informe um motivo com 3 a 500 caracteres'; END IF;
 IF p_day IS NULL OR p_entry_at IS NULL OR p_shift IS NULL OR p_shift NOT IN ('morning','night') THEN RAISE EXCEPTION 'Informe data, turno e entrada válidos'; END IF;
 IF p_day>(now() AT TIME ZONE 'America/Sao_Paulo')::date OR p_entry_at>now() OR p_exit_at>now() OR (p_entry_at AT TIME ZONE 'America/Sao_Paulo')::date<>p_day OR (p_exit_at IS NOT NULL AND p_exit_at<p_entry_at) THEN RAISE EXCEPTION 'Horários inválidos: use horários reais, sem data futura e saída após a entrada'; END IF;
 IF p_amount IS NULL OR p_paid_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity') OR p_paid_amount::text IN ('NaN','Infinity','-Infinity') OR p_amount<0 OR p_amount>100000 OR p_paid_amount<0 OR p_paid_amount>p_amount THEN RAISE EXCEPTION 'Valor pago deve ficar entre zero e o valor do turno'; END IF;
 IF p_exit_at IS NULL AND (p_paid_amount>0 OR p_day<>(now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN RAISE EXCEPTION 'Ponto antigo exige saída; turno aberto não pode ser pago'; END IF;
 PERFORM pg_advisory_xact_lock(742024);
 SELECT * INTO c FROM public.delivery_couriers WHERE id=p_courier_id FOR UPDATE;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Entregador não encontrado'; END IF;
 IF p_entry_id IS NOT NULL THEN
  SELECT * INTO t FROM public.courier_time_entries WHERE id=p_entry_id AND courier_id=p_courier_id FOR UPDATE;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Ponto não encontrado'; END IF;
  IF p_expected_updated_at IS NULL OR t.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION 'Este ponto foi atualizado. Atualize a planilha antes de salvar'; END IF;
  IF t.shift_date<>p_day OR t.shift_code<>p_shift THEN RAISE EXCEPTION 'Não altere o dia ou turno de um ponto existente'; END IF;
  IF t.exit_at IS NOT NULL AND p_exit_at IS NULL THEN RAISE EXCEPTION 'Não é possível reabrir um turno encerrado'; END IF;
 ELSE
  IF NOT c.active OR c.deleted_at IS NOT NULL OR c.user_id IS NULL THEN RAISE EXCEPTION 'Selecione um entregador ativo com conta vinculada'; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM public.courier_time_entries x WHERE x.courier_id=c.id AND (p_entry_id IS NULL OR x.id<>p_entry_id) AND ((x.shift_date=p_day AND x.shift_code=p_shift) OR tstzrange(x.entry_at,x.exit_at,'[)') && tstzrange(p_entry_at,p_exit_at,'[)'))) THEN RAISE EXCEPTION 'Este turno já existe ou os horários se sobrepõem a outro ponto'; END IF;
 SELECT display_name INTO who FROM public.profiles WHERE id=auth.uid();
 event=jsonb_build_object('at',now(),'actor',auth.uid(),'actor_name',who,'reason',trim(p_reason),'before',CASE WHEN t.id IS NOT NULL THEN to_jsonb(t)-'management_audit' ELSE NULL END,'after',jsonb_build_object('entry_at',p_entry_at,'exit_at',p_exit_at,'amount',round(p_amount,2),'paid_amount',round(p_paid_amount,2)));
 IF t.id IS NULL THEN
  INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end,entry_at,exit_at,amount,paid_amount,paid_at,paid_by,paid_by_name,management_audit)
  VALUES(c.id,c.user_id,p_day,p_shift,CASE p_shift WHEN 'morning' THEN '11:00'::time ELSE '18:00'::time END,CASE p_shift WHEN 'morning' THEN '14:00'::time ELSE '22:00'::time END,p_entry_at,p_exit_at,round(p_amount,2),round(p_paid_amount,2),CASE WHEN p_paid_amount>0 THEN now() END,CASE WHEN p_paid_amount>0 THEN auth.uid() END,CASE WHEN p_paid_amount>0 THEN who END,jsonb_build_array(event)) RETURNING id INTO result_id;
 ELSE
  UPDATE public.courier_time_entries SET entry_at=p_entry_at,exit_at=p_exit_at,amount=round(p_amount,2),paid_amount=round(p_paid_amount,2),paid_at=CASE WHEN p_paid_amount>0 THEN now() END,paid_by=CASE WHEN p_paid_amount>0 THEN auth.uid() END,paid_by_name=CASE WHEN p_paid_amount>0 THEN who END,updated_at=now(),management_audit=management_audit||jsonb_build_array(event) WHERE id=t.id RETURNING id INTO result_id;
 END IF;
 IF p_exit_at IS NULL THEN UPDATE public.courier_android_devices SET enabled=true WHERE courier_id=c.id AND NOT revoked AND expires_at>now();
 ELSIF NOT public.courier_has_open_shift(c.id) THEN UPDATE public.courier_android_devices SET enabled=false WHERE courier_id=c.id; DELETE FROM public.courier_locations WHERE courier_id=c.id; END IF;
 RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.manage_courier_time(uuid,uuid,date,text,timestamptz,timestamptz,numeric,numeric,text,timestamptz) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.manage_courier_time(uuid,uuid,date,text,timestamptz,timestamptz,numeric,numeric,text,timestamptz) TO authenticated;