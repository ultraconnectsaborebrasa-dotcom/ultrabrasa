DO $$
DECLARE d text;
BEGIN
 d := pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 IF position('time ''09:00''' IN d)=0 OR position('time ''17:00''' IN d)=0 THEN
  RAISE EXCEPTION 'Validação de abertura do cardápio não encontrada';
 END IF;
 d := replace(d, 'time ''09:00''', 'time ''08:00''');
 d := replace(d, 'Marmitas disponíveis das 09:00 às 14:00', 'Marmitas disponíveis das 08:00 às 14:00');
 d := replace(d, 'time ''17:00''', 'time ''16:00''');
 d := replace(d, 'disponíveis a partir das 17:00', 'disponíveis a partir das 16:00');
 EXECUTE d;
END $$;