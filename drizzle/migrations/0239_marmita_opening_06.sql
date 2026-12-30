-- Open inbound ordering at 06:00; leave proactive service returns at 09:00/18:00.
-- Keep original function attributes, privileges, inventory/closure and checkout logic.
DO $migration$
DECLARE d text;
BEGIN
 d := pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 IF position('::time < time ''08:00''' IN d)=0 OR position('Marmitas disponíveis das 08:00 às 15:30' IN d)=0 THEN
   RAISE EXCEPTION 'Expected catalog start boundary missing';
 END IF;
 d := replace(d,'::time < time ''08:00''','::time < time ''06:00''');
 d := replace(d,'Marmitas disponíveis das 08:00 às 15:30','Marmitas disponíveis das 06:00 às 15:30');
 EXECUTE d;
 d := pg_get_functiondef('public.wa_can_restart_shift(timestamptz,timestamptz,boolean,text,uuid,boolean)'::regprocedure);
 IF position('time ''08:00'' THEN interval ''8 hours''' IN d)=0 THEN
   RAISE EXCEPTION 'Expected WhatsApp restart boundary missing';
 END IF;
 EXECUTE replace(d,'time ''08:00'' THEN interval ''8 hours''','time ''06:00'' THEN interval ''6 hours''');
 d := pg_get_functiondef('public.wa_capture_service_return()'::regprocedure);
 IF position('t >= time ''08:00'' AND t < time ''15:30''' IN d)=0 THEN
   RAISE EXCEPTION 'Expected service capture boundary missing';
 END IF;
 EXECUTE replace(d,'t >= time ''08:00'' AND t < time ''15:30''','t >= time ''06:00'' AND t < time ''15:30''');
END $migration$;
UPDATE public.whatsapp_settings SET business=jsonb_set(business,'{advanceFrom}','"06:00"'::jsonb,true)
WHERE id=1 AND business->>'advanceFrom' IS DISTINCT FROM '06:00';
