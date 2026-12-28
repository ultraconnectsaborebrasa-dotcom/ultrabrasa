CREATE FUNCTION public.kitchen_shift_period(_at timestamptz) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$ SELECT CASE WHEN (_at AT TIME ZONE 'America/Bahia')::time < time '16:00' THEN 'morning' ELSE 'night' END $$;
REVOKE ALL ON FUNCTION public.kitchen_shift_period(timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kitchen_shift_period(timestamptz) TO service_role;
DO $migration$
DECLARE d text; old_block text; new_block text;
BEGIN
 d := pg_get_functiondef('public.assign_kitchen_order_numbers()'::regprocedure);
 old_block := $old$  SELECT * INTO active_shift FROM public.kitchen_shifts WHERE closed_at IS NULL FOR UPDATE;
  IF active_shift.id IS NULL THEN
   INSERT INTO public.kitchen_shifts(code,opened_by) VALUES(CASE WHEN (clock_timestamp() AT TIME ZONE 'America/Bahia')::time < time '16:00' THEN 'morning' ELSE 'night' END,auth.uid()) RETURNING * INTO active_shift;
  END IF;$old$;
 new_block := $new$  PERFORM pg_advisory_xact_lock(742019);
  SELECT * INTO active_shift FROM public.kitchen_shifts WHERE closed_at IS NULL FOR UPDATE;
  IF active_shift.id IS NOT NULL AND (
    active_shift.code IS DISTINCT FROM public.kitchen_shift_period(statement_timestamp())
    OR (active_shift.opened_at AT TIME ZONE 'America/Bahia')::date IS DISTINCT FROM (statement_timestamp() AT TIME ZONE 'America/Bahia')::date
  ) THEN
   UPDATE public.kitchen_shifts SET closed_at=statement_timestamp() WHERE id=active_shift.id;
   active_shift.id := NULL;
  END IF;
  IF active_shift.id IS NULL THEN
   INSERT INTO public.kitchen_shifts(code,opened_by) VALUES(public.kitchen_shift_period(statement_timestamp()),auth.uid()) RETURNING * INTO active_shift;
  END IF;$new$;
 IF position(old_block IN d)=0 THEN RAISE EXCEPTION 'Bloco de turno esperado não encontrado'; END IF;
 EXECUTE replace(d,old_block,new_block);
 d := pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 IF position('time ''14:00''' IN d)=0 OR position('::time < time ''16:00'' THEN' IN d)=0 THEN RAISE EXCEPTION 'Validações do cardápio esperadas não encontradas'; END IF;
 d := replace(d,'time ''14:00''','time ''15:30''');
 d := replace(d,'Marmitas disponíveis das 08:00 às 14:00','Marmitas disponíveis das 08:00 às 15:30');
 d := replace(d,'AND (now() AT TIME ZONE ''America/Bahia'')::time < time ''16:00'' THEN','AND ((now() AT TIME ZONE ''America/Bahia'')::time < time ''16:00'' OR (now() AT TIME ZONE ''America/Bahia'')::time >= time ''23:30'') THEN');
 d := replace(d,'disponíveis a partir das 16:00; preparo a partir das 18:00','disponíveis das 16:00 às 23:30; preparo a partir das 18:00');
 EXECUTE d;
 d := pg_get_functiondef('public.wa_capture_service_return()'::regprocedure);
 IF position('t >= time ''08:00'' AND t < time ''22:10''' IN d)=0 THEN RAISE EXCEPTION 'Janela de captura esperada não encontrada'; END IF;
 d := replace(d,'t >= time ''08:00'' AND t < time ''22:10''','((t >= time ''08:00'' AND t < time ''15:30'') OR (t >= time ''16:00'' AND t < time ''23:30''))');
 EXECUTE d;
END $migration$;
CREATE OR REPLACE FUNCTION public.wa_service_return_window(_target timestamptz, _inbound timestamptz, _now timestamptz) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT coalesce(_now >= _target AND _now < _inbound + interval '24 hours' AND _inbound <= _now AND _now < (_target + CASE
 WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time = time '09:00' THEN interval '6 hours 30 minutes'
 WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time = time '08:00' THEN interval '7 hours 30 minutes'
 WHEN (_target AT TIME ZONE 'America/Sao_Paulo')::time = time '18:00' THEN interval '5 hours 30 minutes'
 ELSE interval '7 hours 30 minutes' END),false);
$$;
REVOKE ALL ON FUNCTION public.wa_service_return_window(timestamptz,timestamptz,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_service_return_window(timestamptz,timestamptz,timestamptz) TO service_role;