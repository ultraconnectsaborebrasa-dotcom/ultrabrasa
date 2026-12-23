DO $migration$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.receipt_acceptance_message()'::regprocedure) INTO definition;
 IF position('''pixPrompt'',payment=''Pix''' IN definition)=0 THEN
 RAISE EXCEPTION 'Expected receipt acceptance Pix expression not found';
 END IF;
 EXECUTE replace(definition,'''pixPrompt'',payment=''Pix''','''pixPrompt'',coalesce(payment=''Pix'',false)');
END $migration$;