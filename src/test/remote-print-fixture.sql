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
