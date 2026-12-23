-- Exercises the installed triggers and RPCs; the inner exception rolls back every test row.
DO $test$
DECLARE actor uuid; who text; oid text := 'test-actor-' || gen_random_uuid(); msg uuid; rid uuid; o jsonb; r public.payment_receipts; st jsonb; before_named int; blocked boolean; s public.cashier_sessions;
BEGIN
 BEGIN
  SELECT user_id INTO actor FROM public.user_roles WHERE role='cashier' LIMIT 1;
  IF actor IS NULL THEN SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1; END IF;
  IF actor IS NULL THEN RAISE EXCEPTION 'Test requires staff'; END IF;
  PERFORM set_config('request.jwt.claim.sub',actor::text,true);
  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
  SELECT coalesce(nullif(trim(display_name),''),'Equipe') INTO who FROM public.profiles WHERE id=actor;
  who := coalesce(who,'Equipe');
  SELECT count(*) INTO before_named FROM public.pdv_state, jsonb_array_elements(data->'orders') v WHERE id=1 AND v ? 'paidByName';

  -- Comanda de teste, aberta por um caminho sem pagamento.
  UPDATE public.pdv_state SET data=jsonb_set(data,'{orders}',(data->'orders')||jsonb_build_array(jsonb_build_object('id',oid,'number',999999,'type','Balcão','customer','Teste baixa','customerPhone','(73) 99999-0001','status','pronto','createdAt',floor(extract(epoch FROM now())*1000),'note','','discount',0,'fee',0,'serviceFee',false,'payments','[]'::jsonb,'items',jsonb_build_array(jsonb_build_object('uid','t1','productId','teste','name','Teste','qty',1,'price',10,'note',''))))),revision=revision+1 WHERE id=1;
  SELECT v INTO o FROM public.pdv_state, jsonb_array_elements(data->'orders') v WHERE id=1 AND v->>'id'=oid;
  IF o IS NULL OR o ? 'paidByName' THEN RAISE EXCEPTION 'Unpaid order must not have a payer: %', o; END IF;

  -- Comprovante solto do mesmo telefone, sem o nono dígito.
  INSERT INTO public.whatsapp_messages(phone,direction,source,kind,status) VALUES('557399990001','in','test','image','received') RETURNING id INTO msg;
  INSERT INTO public.payment_receipts(message_id,phone,state,reason,amount) VALUES(msg,'557399990001','review','teste',0) RETURNING id INTO rid;

  PERFORM public.pay_pdv_cashier(oid,'Dinheiro');
  SELECT v INTO o FROM public.pdv_state, jsonb_array_elements(data->'orders') v WHERE id=1 AND v->>'id'=oid;
  IF o->>'paidByName'<>who OR o->>'paidBy'<>actor::text THEN RAISE EXCEPTION 'Payer not recorded: %', o; END IF;
  IF jsonb_array_length(o->'payments')<>1 OR (o->'payments'->0->>'amount')::numeric<>10 OR o->'payments'->0->>'method'<>'Dinheiro' THEN RAISE EXCEPTION 'Payment changed: %', o->'payments'; END IF;
  IF o->'payments'->0->>'byName'<>who OR o->'payments'->0->>'by'<>actor::text OR NOT (o->'payments'->0 ? 'at') THEN RAISE EXCEPTION 'Payment not stamped: %', o->'payments'; END IF;
  IF o->>'status'<>'pronto' THEN RAISE EXCEPTION 'Stage changed by payment: %', o->>'status'; END IF;
  IF (SELECT count(*) FROM public.pdv_state, jsonb_array_elements(data->'orders') v WHERE id=1 AND v ? 'paidByName')<>before_named+1 THEN RAISE EXCEPTION 'Other orders were stamped'; END IF;

  SELECT * INTO r FROM public.payment_receipts WHERE id=rid;
  IF r.state<>'confirmed' OR r.order_id<>oid OR r.reviewed_by<>actor THEN RAISE EXCEPTION 'Receipt not closed: % % %', r.state, r.order_id, r.reviewed_by; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.payment_receipt_events e WHERE e.receipt_id=rid AND e.actor_name=who) THEN RAISE EXCEPTION 'Receipt closure not audited'; END IF;

  st := public.read_pdv_cashier();
  IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(st->'orders') v WHERE v->>'id'=oid AND v->>'paidByName'=who) THEN RAISE EXCEPTION 'Cashier projection lacks payer'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(st->'orders') v WHERE v ? 'payments') THEN RAISE EXCEPTION 'Cashier projection exposes payments'; END IF;

  -- Conferência cega do caixa.
  UPDATE public.cashier_sessions SET abandoned=true WHERE user_id=actor AND closed_at IS NULL AND NOT abandoned;
  st := public.cashier_session_status();
  IF (st->>'open')::boolean THEN RAISE EXCEPTION 'Session should start closed'; END IF;
  blocked := false; BEGIN PERFORM public.open_cashier_session('morning',-1); EXCEPTION WHEN OTHERS THEN blocked := true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Negative opening accepted'; END IF;
  st := public.open_cashier_session('morning',150.5);
  st := public.open_cashier_session('night',999);
  IF NOT (st->>'already')::boolean THEN RAISE EXCEPTION 'Second opening must keep the first'; END IF;
  st := public.cashier_session_status();
  IF NOT (st->>'open')::boolean OR st->>'shift'<>'morning' OR st ? 'opening_amount' OR st::text LIKE '%150%' THEN RAISE EXCEPTION 'Status must be open without amounts: %', st; END IF;
  IF NOT public.close_cashier_session(170) THEN RAISE EXCEPTION 'Close failed'; END IF;
  SELECT * INTO s FROM public.cashier_sessions WHERE user_id=actor ORDER BY opened_at DESC LIMIT 1;
  IF s.opening_amount<>150.5 OR s.closing_amount<>170 OR s.closed_at IS NULL OR s.shift_code<>'morning' OR s.user_name<>who THEN RAISE EXCEPTION 'Session not stored: %', to_jsonb(s); END IF;
  blocked := false; BEGIN PERFORM public.close_cashier_session(10); EXCEPTION WHEN OTHERS THEN blocked := true; END;
  IF NOT blocked THEN RAISE EXCEPTION 'Closed twice'; END IF;
  IF (public.cashier_session_status()->>'open')::boolean THEN RAISE EXCEPTION 'Session should be closed'; END IF;

  RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='rollback successful test';
 EXCEPTION WHEN SQLSTATE 'ZX001' THEN NULL;
 END;
 RAISE NOTICE 'TEST_OK: payer stamped, receipt closed without extra payment or stage change, blind cashier session stored; all test rows rolled back';
END $test$;
