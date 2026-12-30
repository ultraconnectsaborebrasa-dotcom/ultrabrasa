SELECT set_config('test.staff_role','admin',false);
SELECT public.pdv_pair_print_station('10000000-0000-0000-0000-000000000004','Ultrabrasa Print · Epson TM-T20');
INSERT INTO public.delivery_orders(order_id,customer,phone,address,created_at) VALUES
 ('device-test','Cliente de teste','0000','{"street":"Rua de teste","number":"1","neighborhood":"Bairro"}',(date_trunc('day',now() AT TIME ZONE 'America/Bahia')+interval '18 hours') AT TIME ZONE 'America/Bahia'),
 ('other-order','Outro cliente','0001','{}',now());
UPDATE public.pdv_state SET data=jsonb_build_object('orders',jsonb_build_array(public.test_print_order('device-test','cozinha'))),revision=6 WHERE id=1;
DO $$ BEGIN
 IF has_function_privilege('anon','public.pdv_claim_print_internal(uuid,boolean)','EXECUTE') OR has_function_privilege('authenticated','public.pdv_finish_print_internal(uuid,uuid,uuid,text,boolean)','EXECUTE') OR has_function_privilege('anon','public.pdv_ping_print_station_internal(uuid,boolean)','EXECUTE') THEN RAISE EXCEPTION 'Private core exposed'; END IF;
 IF has_function_privilege('anon','public.pdv_claim_print(uuid)','EXECUTE') OR has_function_privilege('anon','public.pdv_pair_print_station(uuid,text)','EXECUTE') OR has_function_privilege('anon','public.pdv_resolve_print(uuid,text)','EXECUTE') OR has_function_privilege('anon','public.pdv_print_station_status()','EXECUTE') OR has_function_privilege('anon','public.pdv_route_print(text,text,boolean,uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous management exposed'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','',false);
SET ROLE anon;
DO $$ DECLARE j jsonb; w jsonb; BEGIN
 IF public.pdv_device_ping_print_station('10000000-0000-0000-0000-000000000005') THEN RAISE EXCEPTION 'Wrong token ping'; END IF;
 IF public.pdv_device_claim_print('10000000-0000-0000-0000-000000000005')->>'active'<>'false' THEN RAISE EXCEPTION 'Wrong token claim'; END IF;
 IF public.pdv_device_print_status(null)->>'active'<>'false' THEN RAISE EXCEPTION 'Missing token status'; END IF;
 IF NOT public.pdv_device_ping_print_station('10000000-0000-0000-0000-000000000004') THEN RAISE EXCEPTION 'Device requires login'; END IF;
 IF public.pdv_device_print_status('10000000-0000-0000-0000-000000000004')->>'pending'<>'1' THEN RAISE EXCEPTION 'Device queue counts incorrect'; END IF;
 w:=public.pdv_device_claim_print('10000000-0000-0000-0000-000000000004');j:=w->'job';
 IF j->'order'->>'id'<>'device-test' THEN RAISE EXCEPTION 'Device cannot claim canonical order'; END IF;
 IF j->'deviceReceipt'->'delivery'->>'order_id'<>'device-test' OR j->'deviceReceipt'->'delivery'->'address'->>'street'<>'Rua de teste' OR coalesce(j->'deviceReceipt'->>'qrCode','') NOT LIKE 'UBDEL1:%' THEN RAISE EXCEPTION 'Leased delivery or QR missing'; END IF;
 IF public.pdv_device_claim_print('10000000-0000-0000-0000-000000000004') ? 'job' THEN RAISE EXCEPTION 'Duplicate print'; END IF;
 BEGIN PERFORM public.pdv_device_finish_print('10000000-0000-0000-0000-000000000005',(j->>'id')::uuid,(j->>'lease')::uuid,'submitted');RAISE EXCEPTION 'Wrong token finished';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'Central não autorizada' THEN RAISE; END IF; END;
 PERFORM public.pdv_device_finish_print('10000000-0000-0000-0000-000000000004',(j->>'id')::uuid,(j->>'lease')::uuid,'submitted');
END $$;
RESET ROLE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.delivery_qr_codes WHERE order_id='other-order') OR NOT EXISTS(SELECT 1 FROM public.delivery_qr_codes WHERE order_id='device-test') THEN RAISE EXCEPTION 'QR issuance not scoped to claimed delivery'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
SELECT public.pdv_pair_print_station('10000000-0000-0000-0000-000000000006','Notebook principal · Epson TM-T20');
SELECT set_config('request.jwt.claim.sub','',false);
SET ROLE anon;
DO $$ BEGIN
 IF public.pdv_device_ping_print_station('10000000-0000-0000-0000-000000000004') THEN RAISE EXCEPTION 'Revoked token accepted'; END IF;
 IF public.pdv_device_ping_print_station('10000000-0000-0000-0000-000000000006') THEN RAISE EXCEPTION 'Browser token gained device access'; END IF;
 IF public.pdv_device_claim_print('10000000-0000-0000-0000-000000000006')->>'active'<>'false' THEN RAISE EXCEPTION 'Browser token gained queue access'; END IF;
END $$;
RESET ROLE;
