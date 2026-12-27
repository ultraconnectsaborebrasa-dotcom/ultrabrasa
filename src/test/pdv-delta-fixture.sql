-- Run only against isolated CI postgres. Never apply this fixture to production.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE TYPE public.app_role AS ENUM ('admin','cashier','operator','courier');
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT $1='00000000-0000-0000-0000-000000000001'::uuid AND $2='admin'::public.app_role $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE public.pdv_state(id integer PRIMARY KEY, data jsonb NOT NULL, revision integer NOT NULL);
ALTER TABLE public.pdv_state ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.pdv_state TO authenticated;
CREATE POLICY state_read ON public.pdv_state FOR SELECT TO authenticated USING (public.has_role(auth.uid(),'admin'));
INSERT INTO public.pdv_state SELECT 1,jsonb_build_object('orders',
  (SELECT jsonb_agg(jsonb_build_object('id','o'||n,'number',n,'status','cozinha','createdAt',1,'items','[]'::jsonb,'payments','[]'::jsonb,'note',repeat('x',1200)) ORDER BY n) FROM generate_series(1,100) n),
  'products','[]'::jsonb,'settings','{}'::jsonb,'cash','{}'::jsonb,'nextNumber',101,'draft',jsonb_build_object('private',true)),10;
