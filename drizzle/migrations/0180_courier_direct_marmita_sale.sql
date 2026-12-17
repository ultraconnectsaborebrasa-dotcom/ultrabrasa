
CREATE TABLE public.courier_direct_sales(
 id uuid PRIMARY KEY,
 courier_id uuid NOT NULL REFERENCES public.delivery_couriers(id) ON DELETE CASCADE,
 user_id uuid NOT NULL,
 shift_id uuid REFERENCES public.courier_time_entries(id) ON DELETE SET NULL,
 order_id text NOT NULL UNIQUE,
 order_number integer NOT NULL,
 product_id text NOT NULL,
 product_name text NOT NULL,
 quantity integer NOT NULL CHECK(quantity BETWEEN 1 AND 50),
 unit_price numeric NOT NULL CHECK(unit_price>0),
 amount numeric NOT NULL CHECK(amount>0),
 method text NOT NULL,
 customer text NOT NULL DEFAULT '',
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.courier_direct_sales TO authenticated;
GRANT ALL ON public.courier_direct_sales TO service_role;
ALTER TABLE public.courier_direct_sales ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Managers read courier direct sales" ON public.courier_direct_sales FOR SELECT TO authenticated
 USING(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier'));
CREATE POLICY "Courier reads own direct sales" ON public.courier_direct_sales FOR SELECT TO authenticated
 USING(user_id=auth.uid() AND public.has_role(auth.uid(),'courier'));
CREATE INDEX courier_direct_sales_courier_idx ON public.courier_direct_sales(courier_id,created_at DESC);
CREATE INDEX courier_direct_sales_shift_idx ON public.courier_direct_sales(shift_id);

CREATE OR REPLACE FUNCTION public.courier_direct_sale(p_request uuid,p_quantity integer,p_method text,p_customer text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE own public.delivery_couriers; shift uuid; done public.courier_direct_sales; stock_row public.courier_marmita_stock; reserved integer; snapshot jsonb; product jsonb; products jsonb; price numeric; total numeric; order_data jsonb; oid text; num integer; paid_ms bigint;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Somente o entregador pode registrar esta venda'; END IF;
 IF p_request IS NULL THEN RAISE EXCEPTION 'Venda inválida'; END IF;
 IF p_quantity IS NULL OR p_quantity NOT BETWEEN 1 AND 50 THEN RAISE EXCEPTION 'Informe uma quantidade entre 1 e 50'; END IF;
 SELECT * INTO own FROM public.delivery_couriers WHERE user_id=auth.uid() AND active AND deleted_at IS NULL;
 IF own.id IS NULL THEN RAISE EXCEPTION 'Vincule esta conta a um entregador ativo'; END IF;
 PERFORM pg_advisory_xact_lock(742021); PERFORM pg_advisory_xact_lock(742019);
 SELECT * INTO done FROM public.courier_direct_sales WHERE id=p_request;
 IF done.id IS NOT NULL THEN
  IF done.courier_id<>own.id THEN RAISE EXCEPTION 'Venda inválida'; END IF;
  RETURN jsonb_build_object('number',done.order_number,'quantity',done.quantity,'amount',done.amount,'method',done.method,'repeated',true);
 END IF;
 SELECT id INTO shift FROM public.courier_time_entries WHERE courier_id=own.id AND exit_at IS NULL ORDER BY entry_at DESC LIMIT 1;
 IF shift IS NULL THEN RAISE EXCEPTION 'Bata o ponto de entrada antes de registrar uma venda'; END IF;
 SELECT * INTO stock_row FROM public.courier_marmita_stock WHERE courier_id=own.id FOR UPDATE;
 IF stock_row.courier_id IS NULL OR stock_row.journey_status='returned' THEN RAISE EXCEPTION 'Você não tem carga de marmitas registrada'; END IF;
 SELECT coalesce(sum(public.delivery_marmita_quantity(d.order_id)),0)::integer INTO reserved
 FROM public.delivery_orders d LEFT JOIN public.delivery_routes r ON r.id=d.route_id
 WHERE d.status NOT IN ('Entregue','Cancelado') AND coalesce(r.courier_id,d.assigned_courier_id)=own.id;
 IF p_quantity>stock_row.remaining_quantity-reserved THEN RAISE EXCEPTION 'Marmitas livres insuficientes: % disponível(is)',greatest(0,stock_row.remaining_quantity-reserved); END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 IF snapshot IS NULL THEN RAISE EXCEPTION 'O administrador precisa iniciar o PDV'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements_text(coalesce(snapshot->'settings'->'paymentMethods','[]'::jsonb)) m WHERE m=p_method) THEN RAISE EXCEPTION 'Forma de pagamento inválida'; END IF;
 products=snapshot->'products';
 SELECT p INTO product FROM jsonb_array_elements(products) p WHERE p->>'id'=stock_row.product_id;
 price=coalesce((product->>'price')::numeric,0);
 IF product IS NULL OR price<=0 THEN RAISE EXCEPTION 'Produto da carga indisponível no PDV. Avise a loja'; END IF;
 total=round(price*p_quantity,2);
 IF product->>'stock' IS NOT NULL THEN
  SELECT jsonb_agg(CASE WHEN p->>'id'=product->>'id' THEN jsonb_set(p,'{stock}',to_jsonb(greatest(0,(p->>'stock')::integer-p_quantity))) ELSE p END) INTO products FROM jsonb_array_elements(products) p;
 END IF;
 oid='courier-sale-'||p_request::text; num=(snapshot->>'nextNumber')::integer; paid_ms=floor(extract(epoch FROM clock_timestamp())*1000);
 order_data=jsonb_build_object('id',oid,'number',num,'type','Balcão','tableNumber',NULL,'customer',left(coalesce(nullif(btrim(p_customer),''),'Venda direta · '||own.name),120),'customerPhone','',
  'items',jsonb_build_array(jsonb_build_object('uid',gen_random_uuid()::text,'productId',product->>'id','name',product->>'name','price',price,'qty',p_quantity,'note','')),
  'note','Venda direta do entregador '||own.name,'discount',0,'fee',0,'serviceFee',false,'serviceAmount',0,
  'payments',jsonb_build_array(jsonb_build_object('method',p_method,'amount',total,'courierId',own.id)),
  'paymentStatus','pago','paidAt',paid_ms,'status','retirado','createdAt',paid_ms,'sellerId',auth.uid(),'sellerName',own.name,'cashierId',auth.uid()::text,'source','mobile','courierSale',true);
 snapshot=jsonb_set(snapshot,'{products}',products);
 snapshot=jsonb_set(snapshot,'{orders}',jsonb_build_array(order_data)||coalesce(snapshot->'orders','[]'::jsonb));
 snapshot=jsonb_set(snapshot,'{nextNumber}',to_jsonb(num+1));
 UPDATE public.pdv_state SET data=snapshot,revision=revision+1,updated_at=now() WHERE id=1;
 INSERT INTO public.courier_marmita_movements(courier_id,quantity_change,resulting_quantity,kind,actor_id,journey_id,load_id,product_id,reason)
 VALUES(own.id,-p_quantity,stock_row.remaining_quantity-p_quantity,'direct_sale',auth.uid(),stock_row.journey_id,stock_row.current_load_id,stock_row.product_id,'Venda direta #'||num);
 UPDATE public.courier_marmita_stock SET remaining_quantity=remaining_quantity-p_quantity,journey_status=CASE WHEN remaining_quantity-p_quantity=0 THEN 'empty' ELSE journey_status END,updated_at=now(),updated_by=auth.uid() WHERE courier_id=own.id;
 INSERT INTO public.courier_direct_sales(id,courier_id,user_id,shift_id,order_id,order_number,product_id,product_name,quantity,unit_price,amount,method,customer)
 VALUES(p_request,own.id,auth.uid(),shift,oid,num,product->>'id',product->>'name',p_quantity,price,total,p_method,left(coalesce(btrim(p_customer),''),120));
 RETURN jsonb_build_object('number',num,'quantity',p_quantity,'amount',total,'method',p_method,'repeated',false);
END $$;
REVOKE ALL ON FUNCTION public.courier_direct_sale(uuid,integer,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.courier_direct_sale(uuid,integer,text,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.read_courier_direct_sales()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path=public
AS $$
DECLARE own uuid; snapshot jsonb; stock_row public.courier_marmita_stock; today date=(now() AT TIME ZONE 'America/Sao_Paulo')::date;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT id INTO own FROM public.delivery_couriers WHERE user_id=auth.uid() AND active AND deleted_at IS NULL;
 IF own IS NULL THEN RAISE EXCEPTION 'Vincule esta conta a um entregador ativo'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 SELECT * INTO stock_row FROM public.courier_marmita_stock WHERE courier_id=own;
 RETURN jsonb_build_object(
  'product_name',stock_row.product_name,
  'price',(SELECT (p->>'price')::numeric FROM jsonb_array_elements(coalesce(snapshot->'products','[]'::jsonb)) p WHERE p->>'id'=stock_row.product_id),
  'methods',coalesce(snapshot->'settings'->'paymentMethods','[]'::jsonb),
  'sales',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'number',s.order_number,'quantity',s.quantity,'amount',s.amount,'method',s.method,'customer',s.customer,'created_at',s.created_at) ORDER BY s.created_at DESC) FROM public.courier_direct_sales s WHERE s.courier_id=own AND (s.created_at AT TIME ZONE 'America/Sao_Paulo')::date=today),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.read_courier_direct_sales() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_courier_direct_sales() TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.read_courier_settlement(p_day date DEFAULT ((now() AT TIME ZONE 'America/Sao_Paulo'::text))::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $settle$
DECLARE snapshot jsonb; is_admin boolean; staff boolean; result jsonb;
BEGIN
 is_admin=public.has_role(auth.uid(),'admin'); staff=is_admin OR public.has_role(auth.uid(),'cashier');
 IF NOT staff AND NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF p_day IS NULL OR (NOT is_admin AND p_day<>(now() AT TIME ZONE 'America/Sao_Paulo')::date) THEN RAISE EXCEPTION 'Consulta limitada ao dia atual'; END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 WITH orders AS (
 SELECT d.*,o,r.courier_id route_courier,t.id shift_id,t.courier_id shift_courier,t.shift_date,t.shift_code,t.exit_at shift_closed_at FROM public.delivery_orders d LEFT JOIN public.delivery_routes r ON r.id=d.route_id LEFT JOIN public.courier_time_entries t ON t.id=d.courier_shift_id JOIN LATERAL (SELECT value o FROM jsonb_array_elements(coalesce(snapshot->'orders','[]')) value WHERE value->>'id'=d.order_id) x ON true
 ), entries AS (
 SELECT d.order_id,(d.o->>'number')::integer number,d.customer,d.status,coalesce((link->>'courier_id')::uuid,nullif(p->>'courierId','')::uuid,d.route_courier,d.assigned_courier_id,d.shift_courier) courier_id,
 public.courier_receipt_category(p,(d.o->>'paidAt')::bigint,d.departed_at,link->>'category') category,
 (p->>'amount')::numeric amount,p->>'method' method,(d.o->>'paidAt')::bigint paid_at,coalesce(saved.id,d.shift_id) shift_id,coalesce(saved.shift_code,d.shift_code) shift_code,coalesce(saved.exit_at,d.shift_closed_at) shift_closed_at
 FROM orders d CROSS JOIN LATERAL jsonb_array_elements(coalesce(d.o->'payments','[]')) WITH ORDINALITY AS payment(p,ord) CROSS JOIN LATERAL (SELECT d.courier_settlement_links->ord::text link) l LEFT JOIN public.courier_time_entries saved ON saved.id=(link->>'shift_id')::uuid
 WHERE coalesce(saved.shift_date,d.shift_date,(d.created_at AT TIME ZONE 'America/Sao_Paulo')::date)=p_day
 UNION ALL
 SELECT d.order_id,(d.o->>'number')::integer,d.customer,d.status,coalesce(d.route_courier,d.assigned_courier_id,d.shift_courier),'pending',greatest(0,(SELECT coalesce(sum((i->>'price')::numeric*(i->>'qty')::numeric),0) FROM jsonb_array_elements(d.o->'items') i)-coalesce((d.o->>'discount')::numeric,0)+coalesce((d.o->>'fee')::numeric,0)+coalesce((d.o->>'serviceAmount')::numeric,0)),d.payment_method,NULL::bigint,d.shift_id,d.shift_code,d.shift_closed_at
 FROM orders d WHERE jsonb_array_length(coalesce(d.o->'payments','[]'))=0 AND d.status<>'Cancelado' AND coalesce(d.shift_date,(d.created_at AT TIME ZONE 'America/Sao_Paulo')::date)=p_day
 UNION ALL
 SELECT s.order_id,s.order_number,coalesce(nullif(s.customer,''),'Venda direta'),'Venda direta',s.courier_id,CASE WHEN s.method='Dinheiro' THEN 'cash' ELSE 'card' END,s.amount,s.method,floor(extract(epoch FROM s.created_at)*1000)::bigint,t.id,t.shift_code,t.exit_at
 FROM public.courier_direct_sales s LEFT JOIN public.courier_time_entries t ON t.id=s.shift_id
 WHERE coalesce(t.shift_date,(s.created_at AT TIME ZONE 'America/Sao_Paulo')::date)=p_day
 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(coalesce(snapshot->'orders','[]')) c WHERE c->>'id'=s.order_id AND c->>'status'='cancelado')
 )
 SELECT coalesce(jsonb_agg(to_jsonb(e)||jsonb_build_object('courier_name',c.name) ORDER BY c.name,e.shift_code,e.number),'[]') INTO result FROM entries e JOIN public.delivery_couriers c ON c.id=e.courier_id WHERE staff OR (c.user_id=auth.uid() AND c.active);
 RETURN result;
END $settle$;
