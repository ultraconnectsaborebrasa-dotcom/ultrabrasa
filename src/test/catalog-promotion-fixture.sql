-- Disposable database only, no actual customer/product/payment data.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE TYPE public.app_role AS ENUM ('admin','cashier','courier');
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$
 SELECT coalesce(CASE $2 WHEN 'admin' THEN $1='00000000-0000-0000-0000-000000000001'::uuid
 WHEN 'cashier' THEN $1='00000000-0000-0000-0000-000000000002'::uuid
 WHEN 'courier' THEN $1='00000000-0000-0000-0000-000000000003'::uuid END,false)
$$;
GRANT USAGE ON SCHEMA auth TO authenticated, service_role;
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb NOT NULL,revision integer NOT NULL,updated_at timestamptz DEFAULT now());
CREATE TABLE public.catalog_products(product_id text PRIMARY KEY,description text NOT NULL DEFAULT '',image_url text,illustrative boolean DEFAULT false,published boolean DEFAULT true,featured boolean DEFAULT false,sort integer DEFAULT 0,updated_at timestamptz DEFAULT now());
CREATE TABLE public.catalog_settings(id integer PRIMARY KEY,config jsonb);
CREATE TABLE public.whatsapp_settings(id integer PRIMARY KEY,business jsonb);
CREATE TABLE public.delivery_couriers(id uuid PRIMARY KEY,name text,deleted_at timestamptz);
INSERT INTO public.pdv_state VALUES (1,'{"products":[{"id":"m","name":"Marmita teste","category":"Marmitas","active":true,"price":25,"stock":8,"minStock":2,"cost":10},{"id":"h","name":"Hambúrguer teste","category":"Hambúrgueres","active":true,"price":60,"stock":5}],"orders":[{"id":"historic","items":[{"productId":"m","price":25,"qty":1}],"status":"entregue","payments":[{"amount":25}]}],"cash":{"closed":true}}',10,now());
INSERT INTO public.catalog_products(product_id,description,image_url) VALUES ('m','Descrição anterior','/foto.webp');
INSERT INTO public.catalog_settings VALUES(1,'{"dailyOffer":{"productId":"m","title":"Marmita","active":true}}');
INSERT INTO public.delivery_couriers VALUES ('10000000-0000-0000-0000-000000000001','Entregador A',NULL),('10000000-0000-0000-0000-000000000002','Entregador B',NULL);
