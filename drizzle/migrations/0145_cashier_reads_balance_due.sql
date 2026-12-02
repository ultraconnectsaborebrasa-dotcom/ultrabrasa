DO $$ DECLARE d text; BEGIN
 d=pg_get_functiondef('public.read_pdv_cashier()'::regprocedure);
 IF position('''balanceDue''' in d)=0 THEN
  d=replace(d,'''invoice'',o->''invoice'',','''invoice'',o->''invoice'',''balanceDue'',o->''balanceDue'',''refundDue'',o->''refundDue'',');
  IF position('''balanceDue''' in d)=0 THEN RAISE EXCEPTION 'patch failed'; END IF;
  EXECUTE d;
 END IF;
END $$;