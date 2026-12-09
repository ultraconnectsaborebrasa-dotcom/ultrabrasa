DO $patch$
DECLARE def text; original text;
BEGIN
 SELECT pg_get_functiondef('public.purge_person_history(text,uuid,boolean,text)'::regprocedure) INTO def;
 original=def;
 def=replace(def,'''blocked'',blocked);','''blocked'',(blocked AND p_kind<>''staff''),''active_work'',blocked);');
 IF def=original THEN RAISE EXCEPTION 'Preview replacement missing'; END IF;
 original=def;
 def=replace(def,'IF blocked THEN RAISE EXCEPTION','IF blocked AND p_kind<>''staff'' THEN RAISE EXCEPTION');
 IF def=original THEN RAISE EXCEPTION 'Guard replacement missing'; END IF;
 original=def;
 def=replace(def,'INSERT INTO public.pdv_deleted_order_ids(order_id)', 'DELETE FROM public.kitchen_order_numbers WHERE order_id=ANY(orders); INSERT INTO public.pdv_deleted_order_ids(order_id)');
 IF def=original THEN RAISE EXCEPTION 'Kitchen cleanup replacement missing'; END IF;
 EXECUTE def;
END $patch$;