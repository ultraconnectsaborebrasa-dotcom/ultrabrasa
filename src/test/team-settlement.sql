-- Privileged test connection; all test records are rolled back.
BEGIN;
DO $test$
DECLARE actor uuid; courier uuid := gen_random_uuid(); entry uuid := gen_random_uuid(); credit uuid := gen_random_uuid(); result jsonb; blocked boolean;
BEGIN
 SELECT user_id INTO actor FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF actor IS NULL THEN RAISE EXCEPTION 'Test requires admin'; END IF;
 PERFORM set_config('request.jwt.claim.sub',actor::text,true);
 INSERT INTO public.delivery_couriers(id,name,phone) VALUES(courier,'Teste planilha','');
 INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end,exit_at,paid_amount)
 VALUES(courier,actor,current_date,'morning','11:00','14:00',now(),20);
 PERFORM public.add_team_settlement_entry(entry,'courier:'||courier,current_date,'consumption','Almoço e refrigerante',25.9);
 PERFORM public.add_team_settlement_entry(entry,'courier:'||courier,current_date,'consumption','Almoço e refrigerante',25.9);
 IF (SELECT count(*) FROM public.team_settlement_entries WHERE id=entry)<>1 THEN RAISE EXCEPTION 'Duplicate entry'; END IF;
 PERFORM public.add_team_settlement_entry(credit,'courier:'||courier,current_date,'credit','Valor adicional',10);
 result=public.read_team_settlement(current_date,current_date,'courier:'||courier,0);
 IF (result->'totals'->>'owed')::numeric<>50 OR (result->'totals'->>'receivable')::numeric<>25.9 OR (result->'totals'->>'paid')::numeric<>20 THEN RAISE EXCEPTION 'Shift and personal totals must remain separate'; END IF;
 PERFORM public.update_team_settlement_entry(entry,6,false,'Pagamento parcial');
 result=public.read_team_settlement(current_date,current_date,'courier:'||courier,0);
 IF (result->'totals'->>'receivable')::numeric<>19.9 OR (result->'totals'->>'received')::numeric<>6 THEN RAISE EXCEPTION 'Partial balance incorrect'; END IF;
 blocked=false;
 BEGIN PERFORM public.update_team_settlement_entry(entry,26,false,''); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Overpayment allowed'; END IF;
 blocked=false;
 BEGIN PERFORM public.update_team_settlement_entry(entry,0,true,'Cancelar'); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Settled entry cancelled'; END IF;
 blocked=false;
 BEGIN PERFORM public.update_team_settlement_entry(entry,0,false,''); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Settlement reduced without reason'; END IF;
 PERFORM public.update_team_settlement_entry(entry,25.9,false,'Quitação total');
 result=public.read_team_settlement(current_date,current_date,'courier:'||courier,0);
 IF (result->'totals'->>'receivable')::numeric<>0 THEN RAISE EXCEPTION 'Full settlement not applied'; END IF;
 PERFORM public.update_team_settlement_entry(credit,0,true,'Lançamento incorreto');
 result=public.read_team_settlement(current_date,current_date,'courier:'||courier,0);
 IF (result->'totals'->>'owed')::numeric<>40 THEN RAISE EXCEPTION 'Cancelled credit still counted'; END IF;
 IF (SELECT jsonb_array_length(audit) FROM public.team_settlement_entries WHERE id=entry)<>3 THEN RAISE EXCEPTION 'Audit history missing'; END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 blocked=false;
 BEGIN PERFORM public.read_team_settlement(current_date,current_date,'',0); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Non-admin could read'; END IF;
 blocked=false;
 BEGIN PERFORM public.add_team_settlement_entry(gen_random_uuid(),'courier:'||courier,current_date,'debt','Teste bloqueado',6); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Non-admin could create'; END IF;
 blocked=false;
 BEGIN PERFORM public.update_team_settlement_entry(entry,0,false,'Teste bloqueado'); EXCEPTION WHEN OTHERS THEN blocked=true; END;
 IF NOT blocked THEN RAISE EXCEPTION 'Non-admin could settle'; END IF;
END $test$;
ROLLBACK;