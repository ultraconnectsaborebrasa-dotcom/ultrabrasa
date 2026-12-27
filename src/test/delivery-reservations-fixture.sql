-- Disposable PostgreSQL only. Synthetic data, no connection to the real database.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TYPE public.app_role AS ENUM ('admin','cashier','operator','courier');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(CASE $2
   WHEN 'admin' THEN $1='00000000-0000-0000-0000-000000000001'::uuid
   WHEN 'cashier' THEN $1='00000000-0000-0000-0000-000000000002'::uuid
   WHEN 'operator' THEN $1='00000000-0000-0000-0000-000000000003'::uuid
   WHEN 'courier' THEN $1 IN ('00000000-0000-0000-0000-000000000004'::uuid,'00000000-0000-0000-0000-000000000005'::uuid,'00000000-0000-0000-0000-000000000006'::uuid)
 END,false)
$$;
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb NOT NULL,revision integer NOT NULL,updated_at timestamptz DEFAULT now());
CREATE TABLE public.delivery_couriers(
 id uuid PRIMARY KEY,name text NOT NULL,phone text NOT NULL DEFAULT '',user_id uuid,active boolean NOT NULL,
 operational_status text NOT NULL DEFAULT 'available',status_updated_at timestamptz DEFAULT now(),deleted_at timestamptz,deleted_by uuid
);
CREATE TABLE public.delivery_routes(
 id uuid PRIMARY KEY,name text NOT NULL,courier_id uuid,origin text NOT NULL DEFAULT '',created_at timestamptz DEFAULT now(),
 created_by uuid,distance_meters numeric,duration_seconds numeric
);
CREATE TABLE public.delivery_orders(
 id uuid PRIMARY KEY,order_id text UNIQUE NOT NULL,customer_id uuid,customer text NOT NULL DEFAULT '',
 phone text NOT NULL DEFAULT '',address jsonb NOT NULL DEFAULT '{}',payment_method text NOT NULL DEFAULT 'Pix',
 cash_for numeric NOT NULL DEFAULT 0,created_at timestamptz NOT NULL,delivered_at timestamptz,status text NOT NULL,
 route_id uuid,position integer NOT NULL DEFAULT 1,problem text,departed_at timestamptz,assigned_courier_id uuid,
 arrived_at timestamptz,customer_paid_reported_at timestamptz,customer_paid_reported_by uuid,
 customer_paid_rejected_at timestamptz,customer_paid_rejected_by uuid,courier_shift_id uuid,
 courier_settlement_links jsonb NOT NULL DEFAULT '[]',receipt_answer text,receipt_answered_at timestamptz,receipt_answered_by uuid,courier_sequence integer
);
CREATE TABLE public.courier_marmita_stock(
 courier_id uuid PRIMARY KEY,initial_quantity integer NOT NULL,remaining_quantity integer NOT NULL,
 updated_at timestamptz DEFAULT now(),updated_by uuid,product_id text NOT NULL DEFAULT 'm',product_name text NOT NULL DEFAULT 'Marmita',
 journey_id uuid,current_load_id uuid,journey_status text NOT NULL DEFAULT 'active'
);
CREATE TABLE public.courier_time_entries(id uuid PRIMARY KEY,courier_id uuid NOT NULL,exit_at timestamptz);
ALTER TABLE public.pdv_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_couriers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courier_marmita_stock ENABLE ROW LEVEL SECURITY;
CREATE INDEX delivery_orders_active_route_idx ON public.delivery_orders(route_id) WHERE status NOT IN ('Entregue','Cancelado');
CREATE INDEX delivery_pending_idx ON public.delivery_orders(status,created_at);
CREATE INDEX delivery_route_idx ON public.delivery_orders(route_id,position);
CREATE OR REPLACE FUNCTION public.delivery_staff()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$ SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'operator') $function$;
CREATE OR REPLACE FUNCTION public.delivery_marmita_quantity(p_order_id text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 SELECT coalesce(sum((item->>'qty')::integer),0)::integer
 FROM public.pdv_state state,
 jsonb_array_elements(coalesce(state.data->'orders','[]'::jsonb)) orders(value),
 jsonb_array_elements(coalesce(orders.value->'items','[]'::jsonb)) item
 WHERE state.id=1 AND orders.value->>'id'=p_order_id
 AND position('marmita' in lower(coalesce(item->>'name','')))>0;
$function$;
REVOKE EXECUTE ON FUNCTION public.delivery_marmita_quantity(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_marmita_quantity(text) TO service_role;
CREATE FUNCTION public.courier_has_open_shift(p_courier_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT EXISTS(SELECT 1 FROM public.courier_time_entries WHERE courier_id=p_courier_id AND exit_at IS NULL); $$;

-- Helpers are solely for deterministic IDs in this isolated fixture.
CREATE FUNCTION public.ci_driver(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('10000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION public.ci_route(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('20000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE FUNCTION public.ci_order(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('30000000-0000-0000-0000-'||lpad(n::text,12,'0'))::uuid $$;
INSERT INTO public.delivery_couriers(id,name,user_id,active)
 SELECT ci_driver(n),'Test courier '||n,('00000000-0000-0000-0000-'||lpad((n+3)::text,12,'0'))::uuid,n<>3 FROM generate_series(1,5) n;
INSERT INTO public.courier_marmita_stock(courier_id,initial_quantity,remaining_quantity)
 VALUES (ci_driver(1),100,80),(ci_driver(2),50,40),(ci_driver(3),15,10),(ci_driver(5),20,20);
INSERT INTO public.courier_time_entries VALUES(ci_order(2000),ci_driver(1),NULL),(ci_order(2001),ci_driver(2),now());
INSERT INTO public.delivery_routes(id,name,courier_id)
 VALUES(ci_route(1),'route 1',ci_driver(1)),(ci_route(2),'route 2',ci_driver(2)),(ci_route(3),'route 3',ci_driver(3)),(ci_route(4),'no courier',NULL),(ci_route(5),'closed only',ci_driver(2));

INSERT INTO public.pdv_state(id,data,revision)
 SELECT 1,jsonb_build_object('orders',jsonb_agg(jsonb_build_object(
 'id','o'||n,'number',n,'status','pronto','note','test-'||n||repeat('x',800),
 'kitchen',jsonb_build_object('number',n%100),'items',
 CASE WHEN n=9 THEN '[]'::jsonb WHEN n=10 THEN jsonb_build_array(jsonb_build_object('productId','d','name','Refrigerante','qty',2,'price',5))
 ELSE jsonb_build_array(jsonb_build_object('productId','m','name',CASE WHEN n%2=0 THEN 'MARMITA' ELSE 'marmita churrasco' END,'qty',(n%3)+1,'price',20,'note','sem salada'),jsonb_build_object('productId','d','name','Refrigerante','qty',1,'price',5)) END,
 'discount',CASE WHEN n%4=0 THEN 1 ELSE 0 END,'fee',3,'serviceAmount',1,
 'payments',CASE WHEN n%2=0 THEN jsonb_build_array(jsonb_build_object('amount',10,'verification',CASE WHEN n%4=0 THEN 'unverified' ELSE 'confirmed' END)) ELSE '[]'::jsonb END
 ) ORDER BY n),
 'products',jsonb_build_array(jsonb_build_object('id','m','name','Marmita','category','Marmitas','active',true),jsonb_build_object('id','d','name','Refri','category','Bebidas','active',true))),1
 FROM generate_series(1,1325) n;
-- Many historic orders, 32 active deliveries, unique timestamps for delivery ordering.
INSERT INTO public.delivery_orders(id,order_id,created_at,status,route_id,assigned_courier_id,position,courier_sequence,cash_for)
 SELECT ci_order(n),'o'||n,now()-make_interval(mins=>n)-CASE WHEN n>32 THEN interval '3 days' ELSE interval '0' END,
 CASE WHEN n<=32 THEN 'Em rota' WHEN n%2=0 THEN 'Entregue' ELSE 'Cancelado' END,
 CASE WHEN n>32 THEN ci_route(5) WHEN n%3=0 THEN ci_route(2) ELSE ci_route(1) END,
 ci_driver(3),n,n,100
 FROM generate_series(1,1000) n;
-- Historical order on an active route; current-day finalized; unassigned route,
-- direct assignment, missing snapshot, no stock, no active deliveries, inactive courier.
INSERT INTO public.delivery_orders(id,order_id,created_at,status,route_id,assigned_courier_id)
 VALUES (ci_order(1001),'o1001',now()-interval '5 days','Entregue',ci_route(1),ci_driver(3)),
 (ci_order(1002),'o1002',date_trunc('day',now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo','Cancelado',NULL,NULL),
 (ci_order(1003),'o1003',now()-interval '50 seconds','Pronto para entrega',ci_route(4),ci_driver(2)),
 (ci_order(1004),'o1004',now()-interval '40 seconds','Pronto para entrega',NULL,ci_driver(4)),
 (ci_order(1005),'missing',now()-interval '30 seconds','Pronto para entrega',ci_route(2),NULL),
 (ci_order(1006),'o1006',now()-interval '20 seconds','Em rota',ci_route(3),ci_driver(1)),
 (ci_order(1007),'o1007',now()-interval '10 seconds','Pronto para entrega',NULL,NULL);
ANALYZE;
-- Normalize only unordered arrays. Delivery order, every field and the product order must match exactly.
CREATE FUNCTION public.ci_normalize_board(v jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
 SELECT v||jsonb_build_object(
 'couriers',coalesce((SELECT jsonb_agg(x ORDER BY x->>'id') FROM jsonb_array_elements(v->'couriers') x),'[]'::jsonb),
 'routes',coalesce((SELECT jsonb_agg(x ORDER BY x->>'id') FROM jsonb_array_elements(v->'routes') x),'[]'::jsonb))
$$;
CREATE TABLE public.ci_board_reference(actor integer, active_only boolean, board jsonb NOT NULL);
CREATE TABLE public.ci_board_timing(label text PRIMARY KEY, elapsed_ms numeric);
GRANT SELECT,INSERT ON public.ci_board_reference,public.ci_board_timing TO authenticated;
