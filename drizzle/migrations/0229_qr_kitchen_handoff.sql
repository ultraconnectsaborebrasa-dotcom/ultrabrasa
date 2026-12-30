-- Only a successful QR handoff removes an otherwise-ready order from the kitchen.
-- Keep status pronto and the delivery Pronto para entrega; do not trigger departure.
DO $migration$
DECLARE d text; n text; anchor text; replacement text;
BEGIN
 d:=pg_get_functiondef('public.claim_night_delivery_qr(uuid)'::regprocedure);
 IF position('kitchenQrReleased' in d)=0 THEN
  anchor:=$a$IF o->>'status' IN ('aberta','cozinha') AND d.status IN ('Aguardando preparo','Pronto para entrega') THEN$a$;
  replacement:=$a$IF (o->>'status' IN ('aberta','cozinha') OR (o->>'status'='pronto' AND o->'kitchenQrReleased' IS DISTINCT FROM 'true'::jsonb)) AND d.status IN ('Aguardando preparo','Pronto para entrega') THEN$a$;
  n:=replace(d,anchor,replacement);
  IF n=d THEN RAISE EXCEPTION 'QR assigned ready guard not found'; END IF;
  d:=n;
  anchor:=$a$value||jsonb_build_object('status','pronto')$a$;
  IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>2 THEN RAISE EXCEPTION 'QR readiness update count changed'; END IF;
  d:=replace(d,anchor,$a$value||jsonb_build_object('status','pronto','kitchenQrReleased',true)$a$);
  EXECUTE d;
 END IF;

 -- Add just this boolean to the authorized active projections, not payments.
 d:=pg_get_functiondef('public.read_pdv_cashier()'::regprocedure);
 IF position('kitchenQrReleased' in d)=0 THEN
  anchor:=$a$'status',o->>'status','paymentStatus'$a$;
  n:=replace(d,anchor,$a$'status',o->>'status','kitchenQrReleased',coalesce(o->'kitchenQrReleased','false'::jsonb),'paymentStatus'$a$);
  IF n=d THEN RAISE EXCEPTION 'Cashier projection anchor not found'; END IF;
  EXECUTE n;
 END IF;
 d:=pg_get_functiondef('public.read_pdv_operator()'::regprocedure);
 IF position('kitchenQrReleased' in d)=0 THEN
  anchor:=$a$'status',o->>'status','createdAt',o->'createdAt','note'$a$;
  n:=replace(d,anchor,$a$'status',o->>'status','kitchenQrReleased',coalesce(o->'kitchenQrReleased','false'::jsonb),'createdAt',o->'createdAt','note'$a$);
  IF n=d THEN RAISE EXCEPTION 'Operator active projection anchor not found'; END IF;
  EXECUTE n;
 END IF;

 -- Screens no longer list handed-off orders; kitchen bulk commands must also
 -- exclude them server-side, including legacy clients. Delivery-route actions
 -- and manual payment/completion are unchanged.
 d:=pg_get_functiondef('public.bulk_advance_pdv_cashier_orders(text)'::regprocedure);
 IF position('kitchenQrReleased' in d)=0 THEN
  anchor:=$a$o.value->>'status' IN ('aberta','cozinha','pronto','entrega')$a$;
  IF (length(d)-length(replace(d,anchor,'')))/length(anchor)<>2 THEN RAISE EXCEPTION 'Kitchen bulk guard count changed'; END IF;
  d:=replace(d,anchor,$a$o.value->>'status' IN ('aberta','cozinha','pronto','entrega') AND NOT (coalesce(o.value->>'type','')='Delivery' AND o.value->>'status' IN ('pronto','entrega') AND coalesce(o.value->'kitchenQrReleased','false'::jsonb)='true'::jsonb)$a$);
  EXECUTE d;
 END IF;
 d:=pg_get_functiondef('public.bulk_depart_ready_orders()'::regprocedure);
 IF position('kitchenQrReleased' in d)=0 THEN
  anchor:=$a$o->>'status'='pronto' AND o->>'type'='Delivery'$a$;
  n:=replace(d,anchor,$a$o->>'status'='pronto' AND o->>'type'='Delivery' AND coalesce(o->'kitchenQrReleased','false'::jsonb)<>'true'::jsonb$a$);
  IF n=d THEN RAISE EXCEPTION 'Bulk departure guard not found'; END IF;
  EXECUTE n;
 END IF;
END $migration$;
