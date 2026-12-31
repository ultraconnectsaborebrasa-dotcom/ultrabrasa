-- Isolated database; never run against the store.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
CREATE TABLE public.profiles(id uuid PRIMARY KEY,display_name text);
INSERT INTO public.profiles VALUES(auth.uid(),'Teste');
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb,revision integer DEFAULT 0,updated_at timestamptz);
INSERT INTO public.pdv_state(id,data) VALUES(1,'{"orders":[],"nextNumber":1,"settings":{},"products":[
 {"id":"m","name":"Marmita completa","category":"Marmitas","price":20,"stock":10,"active":true},
 {"id":"m2","name":"Marmita pequena","category":" marmitas ","price":15,"stock":10,"active":true},
 {"id":"c","name":"Coca-Cola 350 ml","category":"Bebidas","price":6,"stock":10,"active":true},
 {"id":"g","name":"Guaraná 1 L","category":" Bebidas ","price":8,"stock":10,"active":true},
 {"id":"r","name":"Refri 2 L","category":"Refrigerantes","price":10,"stock":10,"active":true},
 {"id":"h","name":"Combo com Coca-Cola","category":"Hambúrgueres","price":25,"stock":10,"active":true},
 {"id":"s","name":"Suco de manga","category":"Bebidas","price":8,"stock":10,"active":true}
 ]}');
