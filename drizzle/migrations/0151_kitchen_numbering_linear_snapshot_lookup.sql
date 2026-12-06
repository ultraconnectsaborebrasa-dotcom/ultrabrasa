DO $$ DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.assign_kitchen_order_numbers()'::regprocedure) INTO definition;
 definition=replace(definition,'previous_orders jsonb=''[]''','previous_orders jsonb=''[]''; previous_by_id jsonb=''{}''');
 definition=replace(definition,'FOR entry IN SELECT value FROM jsonb_array_elements(NEW.data->''orders'') LOOP','SELECT coalesce(jsonb_object_agg(value->>''id'',value),''{}''::jsonb) INTO previous_by_id FROM jsonb_array_elements(previous_orders) WHERE value->>''id'' IS NOT NULL;'||chr(10)||' FOR entry IN SELECT value FROM jsonb_array_elements(NEW.data->''orders'') LOOP');
 definition=replace(definition,'SELECT value INTO prior FROM jsonb_array_elements(previous_orders) WHERE value->>''id''=entry->>''id'';','prior=previous_by_id->(entry->>''id'');');
 EXECUTE definition;
END $$;