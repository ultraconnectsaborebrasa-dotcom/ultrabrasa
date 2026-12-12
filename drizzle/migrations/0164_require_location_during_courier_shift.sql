CREATE OR REPLACE FUNCTION public.clock_courier_shift(p_action text,p_shift text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE own uuid; work_day date; created_id uuid; open_id uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Somente o entregador pode registrar o próprio ponto'; END IF;
 SELECT id INTO own FROM public.delivery_couriers WHERE user_id=auth.uid() AND active;
 IF own IS NULL THEN RAISE EXCEPTION 'Vincule esta conta a um entregador ativo'; END IF;
 IF p_shift NOT IN ('morning','night') OR p_action NOT IN ('entry','exit') THEN RAISE EXCEPTION 'Ação de ponto inválida'; END IF;
 PERFORM pg_advisory_xact_lock(742024);
 IF p_action='entry' THEN
  IF EXISTS(SELECT 1 FROM public.courier_time_entries WHERE courier_id=own AND exit_at IS NULL) THEN RAISE EXCEPTION 'Encerre o turno anterior antes de iniciar outro'; END IF;
  work_day=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
  INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end)
  VALUES(own,auth.uid(),work_day,p_shift,CASE p_shift WHEN 'morning' THEN '11:00'::time ELSE '18:00'::time END,CASE p_shift WHEN 'morning' THEN '14:00'::time ELSE '22:00'::time END)
  ON CONFLICT(courier_id,shift_date,shift_code) DO NOTHING RETURNING id INTO created_id;
  IF created_id IS NULL THEN RAISE EXCEPTION 'Este turno já foi registrado hoje'; END IF;
  UPDATE public.courier_android_devices SET enabled=true WHERE user_id=auth.uid() AND courier_id=own AND NOT revoked AND expires_at>now();
 ELSE
  SELECT id INTO open_id FROM public.courier_time_entries WHERE courier_id=own AND shift_code=p_shift AND exit_at IS NULL ORDER BY entry_at DESC LIMIT 1 FOR UPDATE;
  IF open_id IS NULL THEN RAISE EXCEPTION 'Nenhuma entrada aberta para este turno'; END IF;
  UPDATE public.courier_time_entries SET exit_at=now(),updated_at=now() WHERE id=open_id;
  UPDATE public.courier_android_devices SET enabled=false WHERE user_id=auth.uid() AND courier_id=own;
  DELETE FROM public.courier_locations WHERE courier_id=own;
 END IF;
END $function$;

CREATE OR REPLACE FUNCTION public.disable_courier_location() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE own uuid;
BEGIN
 IF NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT id INTO own FROM public.delivery_couriers WHERE user_id=auth.uid() AND active;
 IF own IS NULL THEN RAISE EXCEPTION 'Vincule esta conta a um entregador ativo'; END IF;
 IF EXISTS(SELECT 1 FROM public.courier_time_entries WHERE courier_id=own AND exit_at IS NULL) THEN RAISE EXCEPTION 'A localização é obrigatória durante o turno. Registre a saída para desativar.'; END IF;
 UPDATE public.courier_android_devices SET enabled=false WHERE user_id=auth.uid() AND courier_id=own;
 DELETE FROM public.courier_locations WHERE courier_id=own;
END $function$;

CREATE OR REPLACE FUNCTION public.courier_android_exchange(p_secret_hash text,p_action text,p_latitude double precision DEFAULT NULL,p_longitude double precision DEFAULT NULL,p_accuracy numeric DEFAULT NULL,p_observed_at timestamptz DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $function$
DECLARE device public.courier_android_devices; shift_id uuid; tracking boolean;
BEGIN
 SELECT * INTO device FROM public.courier_android_devices WHERE secret_hash=p_secret_hash AND NOT revoked AND expires_at>now() FOR UPDATE;
 IF device.id IS NULL OR NOT public.has_role(device.user_id,'courier') OR NOT EXISTS(SELECT 1 FROM public.delivery_couriers WHERE id=device.courier_id AND user_id=device.user_id AND active) THEN RAISE EXCEPTION 'Aparelho sem autorização'; END IF;
 IF p_action NOT IN ('status','resume','pause','location') OR p_action IS NULL THEN RAISE EXCEPTION 'Ação inválida'; END IF;
 SELECT id INTO shift_id FROM public.courier_time_entries WHERE courier_id=device.courier_id AND exit_at IS NULL FOR UPDATE;
 IF p_action='pause' AND shift_id IS NOT NULL THEN RAISE EXCEPTION 'A localização é obrigatória durante o turno. Registre a saída para desativar.'; END IF;
 IF p_action IN ('resume','pause') THEN
  UPDATE public.courier_android_devices SET enabled=(p_action='resume') WHERE id=device.id RETURNING * INTO device;
  IF p_action='pause' THEN DELETE FROM public.courier_locations WHERE courier_id=device.courier_id; END IF;
 END IF;
 tracking=device.enabled AND shift_id IS NOT NULL;
 IF p_action='location' AND tracking THEN
  IF p_latitude IS NULL OR NOT (p_latitude BETWEEN -90 AND 90) OR p_longitude IS NULL OR NOT (p_longitude BETWEEN -180 AND 180) OR p_accuracy IS NULL OR NOT (p_accuracy BETWEEN 0 AND 100000) OR p_observed_at IS NULL OR p_observed_at<now()-interval '2 minutes' OR p_observed_at>now()+interval '15 seconds' THEN RAISE EXCEPTION 'Localização inválida ou antiga'; END IF;
  INSERT INTO public.courier_locations(courier_id,user_id,latitude,longitude,accuracy_meters,located_at,updated_at) VALUES(device.courier_id,device.user_id,p_latitude,p_longitude,p_accuracy,p_observed_at,now())
  ON CONFLICT(courier_id) DO UPDATE SET latitude=EXCLUDED.latitude,longitude=EXCLUDED.longitude,accuracy_meters=EXCLUDED.accuracy_meters,located_at=EXCLUDED.located_at,updated_at=now() WHERE public.courier_locations.located_at<EXCLUDED.located_at;
 END IF;
 UPDATE public.courier_android_devices SET last_seen_at=now() WHERE id=device.id;
 RETURN jsonb_build_object('enabled',device.enabled,'shift_open',shift_id IS NOT NULL,'tracking',tracking);
END $function$;