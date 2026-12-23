DO $$
DECLARE definition text;
BEGIN
 SELECT pg_get_functiondef('public.read_delivery_board()'::regprocedure) INTO definition;
 IF definition IS NULL OR position('''number'',o->''number''' in definition)=0 THEN
  RAISE EXCEPTION 'Projeção da comanda não encontrada em read_delivery_board';
 END IF;
 definition=replace(definition,'''number'',o->''number''','''number'',o->''number'',''note'',coalesce(o->>''note'','''')');
 EXECUTE definition;
END $$;