BEGIN;
DO $$
DECLARE
  account record;
  shift_id uuid;
  device_secret text := repeat('a', 64);
  paused_message text;
  result jsonb;
BEGIN
  SELECT c.id AS courier_id, c.user_id INTO account
  FROM public.delivery_couriers c
  JOIN public.user_roles r ON r.user_id=c.user_id AND r.role='courier'
  WHERE c.active AND c.deleted_at IS NULL
    AND NOT EXISTS(SELECT 1 FROM public.courier_time_entries t WHERE t.courier_id=c.id AND t.exit_at IS NULL)
  LIMIT 1;
  IF account.courier_id IS NULL THEN RAISE EXCEPTION 'Nenhum entregador sem turno aberto disponível para o teste'; END IF;

  INSERT INTO public.courier_time_entries(courier_id,user_id,shift_date,shift_code,scheduled_start,scheduled_end)
  VALUES(account.courier_id,account.user_id,date '2099-01-01','morning',time '11:00',time '14:00') RETURNING id INTO shift_id;
  INSERT INTO public.courier_android_devices(courier_id,user_id,secret_hash,enabled)
  VALUES(account.courier_id,account.user_id,device_secret,true);
  INSERT INTO public.courier_locations(courier_id,user_id,latitude,longitude,accuracy_meters)
  VALUES(account.courier_id,account.user_id,-16.35,-39.57,8);

  BEGIN
    PERFORM public.courier_android_exchange(device_secret,'pause');
  EXCEPTION WHEN OTHERS THEN paused_message=SQLERRM; END;
  IF paused_message IS DISTINCT FROM 'A localização é obrigatória durante o turno. Registre a saída para desativar.' THEN
    RAISE EXCEPTION 'Pausa nativa durante turno não foi bloqueada: %',coalesce(paused_message,'sem erro');
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.courier_android_devices WHERE secret_hash=device_secret AND enabled)
    OR NOT EXISTS(SELECT 1 FROM public.courier_locations WHERE courier_id=account.courier_id) THEN
    RAISE EXCEPTION 'Pausa recusada alterou aparelho ou posição';
  END IF;

  PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',account.user_id,'role','authenticated')::text,true);
  paused_message=NULL;
  BEGIN PERFORM public.disable_courier_location(); EXCEPTION WHEN OTHERS THEN paused_message=SQLERRM; END;
  IF paused_message IS DISTINCT FROM 'A localização é obrigatória durante o turno. Registre a saída para desativar.' THEN
    RAISE EXCEPTION 'Desativação autenticada durante turno não foi bloqueada: %',coalesce(paused_message,'sem erro');
  END IF;

  PERFORM public.clock_courier_shift('exit','morning');
  IF EXISTS(SELECT 1 FROM public.courier_locations WHERE courier_id=account.courier_id)
    OR EXISTS(SELECT 1 FROM public.courier_android_devices WHERE secret_hash=device_secret AND enabled)
    OR EXISTS(SELECT 1 FROM public.courier_time_entries WHERE id=shift_id AND exit_at IS NULL) THEN
    RAISE EXCEPTION 'Saída não encerrou ponto, aparelho e posição';
  END IF;

  result=public.courier_android_exchange(device_secret,'pause');
  IF coalesce((result->>'shift_open')::boolean,true) OR coalesce((result->>'tracking')::boolean,true) THEN
    RAISE EXCEPTION 'Pausa após saída não foi aceita';
  END IF;
END $$;
ROLLBACK;
