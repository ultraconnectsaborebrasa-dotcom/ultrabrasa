-- Disposable database only: minimal tables and the pre-0229 RPC definitions.
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.has_role(actor uuid, role text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT actor IS NOT NULL $$;
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb NOT NULL,revision integer NOT NULL DEFAULT 0,updated_at timestamptz);
CREATE TABLE public.profiles(id uuid PRIMARY KEY,display_name text);
CREATE TABLE public.delivery_couriers(id uuid PRIMARY KEY,user_id uuid,active boolean,deleted_at timestamptz,operational_status text,name text);
CREATE TABLE public.delivery_routes(id uuid PRIMARY KEY,name text,courier_id uuid,origin text,created_by uuid,created_at timestamptz DEFAULT now());
CREATE TABLE public.delivery_orders(id uuid PRIMARY KEY,order_id text UNIQUE,created_at timestamptz NOT NULL,status text,route_id uuid,assigned_courier_id uuid,address jsonb,position integer DEFAULT 0,departed_at timestamptz);
CREATE TABLE public.delivery_qr_codes(order_id text PRIMARY KEY,token uuid UNIQUE NOT NULL);
CREATE FUNCTION public.courier_has_open_shift(c uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE FUNCTION public.delivery_qr_special_marmita(o jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT true $$;
CREATE FUNCTION public.validate_delivery_input(a jsonb) RETURNS void LANGUAGE plpgsql AS $$ BEGIN IF a->'address' IS NULL THEN RAISE EXCEPTION 'endereço'; END IF; END $$;
CREATE FUNCTION public.assert_courier_marmita_stock(c uuid,ids uuid[],extra uuid) RETURNS void LANGUAGE plpgsql AS $$ BEGIN RETURN; END $$;
CREATE OR REPLACE FUNCTION public.claim_night_delivery_qr(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE c public.delivery_couriers; d public.delivery_orders; target uuid; rid uuid; snapshot jsonb; o jsonb; result_number integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Entre com a conta de entregador para ler a comanda'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT * INTO c FROM public.delivery_couriers WHERE user_id=auth.uid() AND active AND deleted_at IS NULL FOR UPDATE;
 IF c.id IS NULL OR NOT public.courier_has_open_shift(c.id) OR c.operational_status<>'available' THEN RAISE EXCEPTION 'Bata o ponto de entrada e fique disponível antes de ler a comanda'; END IF;
 SELECT dd.* INTO d FROM public.delivery_orders dd JOIN public.delivery_qr_codes q ON q.order_id=dd.order_id WHERE q.token=p_token FOR UPDATE OF dd;
 IF d.id IS NULL THEN RAISE EXCEPTION 'QR code inválido'; END IF;
 IF (d.created_at AT TIME ZONE 'America/Bahia')::date <> (now() AT TIME ZONE 'America/Bahia')::date THEN RAISE EXCEPTION 'Este código não é de uma entrega da noite de hoje ou de uma marmita especial de hoje'; END IF;
 IF d.status IN ('Entregue','Cancelado') THEN RAISE EXCEPTION 'Entrega já encerrada'; END IF;
 SELECT courier_id INTO target FROM public.delivery_routes WHERE id=d.route_id FOR UPDATE;
 target=coalesce(target,d.assigned_courier_id);
 IF target IS NOT NULL AND target<>c.id THEN RAISE EXCEPTION 'Esta entrega já está designada para outro motoboy'; END IF;
 SELECT value INTO o FROM jsonb_array_elements(snapshot->'orders') WHERE value->>'id'=d.order_id;
 IF o IS NULL OR o->>'type'<>'Delivery' OR o->>'status' NOT IN ('aberta','cozinha','pronto','entrega') THEN RAISE EXCEPTION 'Comanda indisponível para retirada'; END IF;
 IF (d.created_at AT TIME ZONE 'America/Bahia')::time < time '16:00' AND NOT public.delivery_qr_special_marmita(o) THEN RAISE EXCEPTION 'Este código não é de uma marmita com observação ou refrigerante'; END IF;
 result_number=(o->>'number')::integer;
 IF target=c.id AND d.route_id IS NOT NULL THEN
  IF o->>'status' IN ('aberta','cozinha') AND d.status IN ('Aguardando preparo','Pronto para entrega') THEN
   UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=d.order_id THEN value||jsonb_build_object('status','pronto') ELSE value END) FROM jsonb_array_elements(snapshot->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
   UPDATE public.delivery_orders SET status='Pronto para entrega' WHERE id=d.id;
   RETURN jsonb_build_object('number',result_number,'alreadyAssigned',false);
  END IF;
  RETURN jsonb_build_object('number',result_number,'alreadyAssigned',true);
 END IF;
 IF d.status NOT IN ('Aguardando preparo','Pronto para entrega') THEN RAISE EXCEPTION 'Entrega indisponível'; END IF;
 IF d.route_id IS NOT NULL THEN RAISE EXCEPTION 'Peça à loja para liberar a rota antes de ler este código'; END IF;
 PERFORM public.validate_delivery_input(jsonb_build_object('address',d.address));
 PERFORM public.assert_courier_marmita_stock(c.id,ARRAY[d.id],NULL);
 UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=d.order_id THEN value||jsonb_build_object('status','pronto') ELSE value END) FROM jsonb_array_elements(snapshot->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
 SELECT r.id INTO rid FROM public.delivery_routes r WHERE r.courier_id=c.id AND EXISTS(SELECT 1 FROM public.delivery_orders x WHERE x.route_id=r.id AND x.status='Pronto para entrega') AND NOT EXISTS(SELECT 1 FROM public.delivery_orders x WHERE x.route_id=r.id AND x.status='Em rota') ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE;
 IF rid IS NULL THEN rid=gen_random_uuid(); INSERT INTO public.delivery_routes(id,name,courier_id,origin,created_by) VALUES(rid,'Entregas · '||left(c.name,80),c.id,coalesce(snapshot->'business'->>'address',''),auth.uid()); END IF;
 UPDATE public.delivery_orders SET status='Pronto para entrega',route_id=rid,assigned_courier_id=c.id,position=(SELECT coalesce(max(position),0)+1 FROM public.delivery_orders WHERE route_id=rid) WHERE id=d.id;
 RETURN jsonb_build_object('number',result_number,'alreadyAssigned',false);
END $function$;

CREATE OR REPLACE FUNCTION public.read_pdv_cashier()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; day_start bigint;
BEGIN
 IF NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 day_start=floor(extract(epoch FROM (now() AT TIME ZONE 'America/Sao_Paulo')::date)*1000);
 RETURN jsonb_build_object(
 'products',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','category',p->>'category','price',p->'price','stock',p->'stock','active',p->'active')) FROM jsonb_array_elements(coalesce(snapshot->'products','[]')) p),'[]'),
 'orders',coalesce((SELECT jsonb_agg(jsonb_build_object('id',o->>'id','number',o->'number','kitchen',o->'kitchen','type',o->>'type','tableNumber',o->'tableNumber','customer',o->>'customer','customerPhone',o->>'customerPhone','invoice',o->'invoice','balanceDue',o->'balanceDue','refundDue',o->'refundDue','delivery',o->'delivery','status',o->>'status','paymentStatus',o->>'paymentStatus','paidByName',CASE WHEN o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o->'payments','[]'))>0 THEN coalesce(nullif(o->>'paidByName',''),(SELECT pr.display_name FROM public.profiles pr WHERE pr.id::text=o->>'cashierId')) END,'hasPayment',jsonb_array_length(coalesce(o->'payments','[]'))>0,'createdAt',o->'createdAt','note',o->>'note','extraFee',coalesce(o->>'extraFee','0')::numeric,'discount',coalesce(o->>'discount','0')::numeric,'fee',coalesce(o->>'fee','0')::numeric,'serviceFee',coalesce((o->>'serviceFee')::boolean,false),'serviceAmount',coalesce(o->>'serviceAmount','0')::numeric,'total',greatest(0,(SELECT coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0) FROM jsonb_array_elements(o->'items') i)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0)),'items',(SELECT jsonb_agg(jsonb_build_object('uid',i->>'uid','productId',i->>'productId','name',i->>'name','qty',i->'qty','price',i->'price','note',i->'note')) FROM jsonb_array_elements(o->'items') i)) ORDER BY (o->>'createdAt')::bigint) FROM jsonb_array_elements(coalesce(snapshot->'orders','[]')) o WHERE o->>'status' IN ('aberta','cozinha','pronto','entrega') OR (o->>'status' IN ('entregue','retirado','pago') AND coalesce((o->>'paidAt')::bigint,(o->>'createdAt')::bigint)>=day_start)),'[]'),
 'autoServiceOnTable',coalesce((snapshot->'settings'->>'autoServiceOnTable')::boolean,true),'deliveryFee',coalesce((snapshot->'settings'->>'deliveryFee')::numeric,0),'serviceFeePct',coalesce((snapshot->'settings'->>'serviceFeePct')::numeric,0),'paymentMethods',coalesce(snapshot->'settings'->'paymentMethods','[]'));
END $function$;

CREATE OR REPLACE FUNCTION public.read_pdv_operator()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; active_orders jsonb; own_history jsonb;
BEGIN
 IF NOT (public.has_role(auth.uid(),'operator') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',o->>'id','number',o->'number','kitchen',o->'kitchen','type',o->>'type','tableNumber',o->'tableNumber','customer',o->>'customer','customerPhone',CASE WHEN o->>'sellerId'=auth.uid()::text THEN o->>'customerPhone' ELSE NULL END,'status',o->>'status','createdAt',o->'createdAt','note',o->>'note','own',o->>'sellerId'=auth.uid()::text,'total',(SELECT greatest(0,coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,CASE WHEN coalesce((o->>'serviceFee')::boolean,false) THEN round(coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0)*coalesce((snapshot->'settings'->>'serviceFeePct')::numeric,0)/100,2) ELSE 0 END)) FROM jsonb_array_elements(o->'items') i),'items',(SELECT jsonb_agg(jsonb_build_object('name',i->>'name','qty',i->'qty','price',i->'price','note',i->>'note')) FROM jsonb_array_elements(o->'items') i)) ORDER BY (o->>'createdAt')::numeric DESC),'[]'::jsonb) INTO active_orders FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'status' IN ('cozinha','pronto','aberta');
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',o->>'id','number',o->'number','kitchen',o->'kitchen','type',o->>'type','tableNumber',o->'tableNumber','customer',o->>'customer','customerPhone',o->>'customerPhone','status',o->>'status','createdAt',o->'createdAt','paidAt',o->'paidAt','note',o->>'note','items',(SELECT jsonb_agg(jsonb_build_object('name',i->>'name','qty',i->'qty','note',i->>'note')) FROM jsonb_array_elements(o->'items') i)) ORDER BY (o->>'createdAt')::numeric DESC),'[]'::jsonb) INTO own_history FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'sellerId'=auth.uid()::text;
 RETURN jsonb_build_object('deliveryFee',coalesce((snapshot->'settings'->>'deliveryFee')::numeric,0),'products',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p->>'id','name',p->>'name','category',p->>'category','stock',p->'stock','price',p->'price')) FROM jsonb_array_elements(snapshot->'products') p WHERE (p->>'active')::boolean AND (p->>'price')::numeric>0),'[]'::jsonb),'orders',active_orders,'history',own_history,'ownSales',(SELECT count(*) FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'sellerId'=auth.uid()::text AND o->>'status'='pago'),'ownOrders',(SELECT count(*) FROM jsonb_array_elements(snapshot->'orders') o WHERE o->>'sellerId'=auth.uid()::text AND o->>'status'<>'cancelado'));
END $function$;

CREATE OR REPLACE FUNCTION public.bulk_advance_pdv_cashier_orders(action text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; changed integer := 0;
BEGIN
 IF NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF action NOT IN ('ready','finish') THEN RAISE EXCEPTION 'Ação inválida'; END IF;
 PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 IF action='ready' THEN
  SELECT count(*) INTO changed FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o WHERE o.value->>'status'='cozinha';
 ELSE
  SELECT count(*) INTO changed FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o WHERE o.value->>'status' IN ('aberta','cozinha','pronto','entrega');
 END IF;
 IF changed=0 THEN RETURN 0; END IF;
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(
  CASE
   WHEN action='ready' AND o.value->>'status'='cozinha' THEN o.value||jsonb_build_object('status','pronto')
   WHEN action='finish' AND o.value->>'status' IN ('aberta','cozinha','pronto','entrega') THEN o.value||jsonb_build_object('status',CASE WHEN o.value->>'type'='Delivery' THEN 'entregue' ELSE 'retirado' END)
   ELSE o.value
  END
 )) INTO snapshot FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) o;
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 RETURN changed;
END $function$;

CREATE OR REPLACE FUNCTION public.bulk_depart_ready_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE snapshot jsonb; ids text[]; changed integer;
BEGIN
 IF NOT (public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'admin')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 PERFORM pg_advisory_xact_lock(742019);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT array_agg(o->>'id' ORDER BY ordinality) INTO ids FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) WITH ORDINALITY AS items(o,ordinality) WHERE o->>'status'='pronto' AND o->>'type'='Delivery';
 changed=coalesce(cardinality(ids),0);
 IF changed=0 THEN RETURN 0; END IF;
 PERFORM id FROM public.delivery_orders WHERE order_id=ANY(ids) ORDER BY id FOR UPDATE;
 IF EXISTS(SELECT 1 FROM unnest(ids) AS selected(order_id) LEFT JOIN public.delivery_orders d ON d.order_id=selected.order_id WHERE d.id IS NULL OR d.status IN ('Entregue','Cancelado')) THEN RAISE EXCEPTION 'Há pedido pronto com entrega encerrada ou sem cadastro. Confira as rotas antes de enviar todos.'; END IF;
 SELECT jsonb_set(snapshot,'{orders}',jsonb_agg(CASE WHEN o->>'id'=ANY(ids) THEN o||jsonb_build_object('status','entrega') ELSE o END ORDER BY ordinality)) INTO snapshot FROM jsonb_array_elements(snapshot->'orders') WITH ORDINALITY AS items(o,ordinality);
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 UPDATE public.delivery_orders SET status='Em rota',departed_at=coalesce(departed_at,now()) WHERE order_id=ANY(ids) AND status NOT IN ('Entregue','Cancelado');
 RETURN changed;
END $function$;
