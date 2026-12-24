DO $migration$
DECLARE src text; old_pattern text := '^(rua|r\.|av\.?|avenida|travessa|tv\.?|alameda|estrada|rodovia|loteamento|condominio|condomínio|praça|praca)[[:space:]]+[^[:space:]]'; new_pattern text := '^((rua|r\.?|av\.?|avenida|caminho|travessa|tv\.?|alameda|estrada|rodovia|loteamento|condominio|condomínio|praça|praca)[[:space:]]+[^[:space:]]|br[-[:space:]]?[0-9]{2,3}([[:space:]]|$))';
BEGIN
 SELECT pg_get_functiondef('public.wa_confirm_request(text,text,integer,jsonb,numeric)'::regprocedure) INTO src;
 IF strpos(src,old_pattern)=0 THEN RAISE EXCEPTION 'Expected confirmation address guard not found'; END IF;
 EXECUTE replace(src,old_pattern,new_pattern);
END $migration$;
REVOKE ALL ON FUNCTION public.wa_confirm_request(text,text,integer,jsonb,numeric) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wa_confirm_request(text,text,integer,jsonb,numeric) TO service_role;