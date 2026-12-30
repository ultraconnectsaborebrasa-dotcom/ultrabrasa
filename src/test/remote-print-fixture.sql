-- Disposable PostgreSQL instance; never run in production.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.has_role(_id uuid,_role text) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT _id IS NOT NULL AND _role=coalesce(current_setting('test.staff_role',true),'')
$$;
CREATE FUNCTION public.wa_staff() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier') $$;
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb,revision bigint);
CREATE FUNCTION public.test_print_order(i text,stage text,qty int DEFAULT 1,paid boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql AS $$
 SELECT jsonb_build_object('id',i,'number',i,'status',stage,'type','Delivery','createdAt',1,'customer','Teste','items',jsonb_build_array(jsonb_build_object('name','Comanda sintética','qty',qty,'price',10)),
 'payments',CASE WHEN paid THEN '[{"method":"Pix","amount":10}]'::jsonb ELSE '[]'::jsonb END,'paymentStatus',CASE WHEN paid THEN 'pago' ELSE 'pendente' END)
$$;
INSERT INTO public.pdv_state VALUES(1,jsonb_build_object('orders',jsonb_build_array(public.test_print_order('historical','cozinha'))),1);

-- Minimal delivery schema used by the native leased-receipt projection.
CREATE TABLE public.delivery_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),order_id text NOT NULL UNIQUE,
 customer text NOT NULL DEFAULT '',phone text NOT NULL DEFAULT '',address jsonb NOT NULL DEFAULT '{}',
 payment_method text NOT NULL DEFAULT 'Pix',cash_for numeric NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),status text NOT NULL DEFAULT 'Aguardando preparo'
);
CREATE TABLE public.delivery_qr_codes(order_id text PRIMARY KEY REFERENCES public.delivery_orders(order_id),token uuid UNIQUE NOT NULL DEFAULT gen_random_uuid());
CREATE FUNCTION public.delivery_qr_special_marmita(o jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
 SELECT EXISTS(SELECT 1 FROM jsonb_array_elements(o->'items') i WHERE i->>'name' ILIKE '%marmita%' AND i->>'note'='Observação')
$$;
REVOKE ALL ON public.delivery_orders,public.delivery_qr_codes FROM PUBLIC,anon,authenticated;
