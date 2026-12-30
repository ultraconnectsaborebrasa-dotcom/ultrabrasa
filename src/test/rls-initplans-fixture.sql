-- Disposable PostgreSQL only; invented identities and rows (no production data).
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE anon NOLOGIN;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated,anon;
CREATE TYPE public.app_role AS ENUM ('admin','cashier','courier','operator');
CREATE TABLE public.user_roles(user_id uuid,role public.app_role,PRIMARY KEY(user_id,role));
INSERT INTO public.user_roles VALUES ('00000000-0000-0000-0000-000000000001','admin'),('00000000-0000-0000-0000-000000000002','cashier'),('00000000-0000-0000-0000-000000000003','courier'),('00000000-0000-0000-0000-000000000004','operator');
CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=_user_id AND role=_role) $$;
CREATE FUNCTION public.wa_staff() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier') $$;
CREATE TABLE public.delivery_orders(id int primary key);
CREATE TABLE public.payment_receipts(id int primary key);
CREATE TABLE public.whatsapp_messages(id int primary key);
INSERT INTO public.delivery_orders SELECT generate_series(1,2000);
INSERT INTO public.payment_receipts SELECT generate_series(1,1000);
INSERT INTO public.whatsapp_messages SELECT generate_series(1,15000);
ALTER TABLE public.delivery_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.delivery_orders,public.payment_receipts,public.whatsapp_messages TO authenticated,anon;
CREATE POLICY delivery_read ON public.delivery_orders FOR SELECT TO authenticated USING (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY receipts_staff_read ON public.payment_receipts FOR SELECT TO authenticated USING (wa_staff());
CREATE POLICY "admins read wa msg" ON public.whatsapp_messages FOR SELECT TO authenticated USING (has_role(auth.uid(),'admin'::app_role));
CREATE POLICY "cashier read wa msg" ON public.whatsapp_messages FOR SELECT TO authenticated USING (has_role(auth.uid(),'cashier'::app_role));
ANALYZE;
CREATE FUNCTION public.assert_read_access() RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
DECLARE i integer; d bigint; r bigint; w bigint; expected_d bigint; expected_r bigint; expected_w bigint;
BEGIN
 FOR i IN 1..6 LOOP
   PERFORM set_config('request.jwt.claim.sub',CASE WHEN i=6 THEN '' ELSE '00000000-0000-0000-0000-00000000000'||i END,true);
   SELECT count(*) INTO d FROM public.delivery_orders;
   SELECT count(*) INTO r FROM public.payment_receipts;
   SELECT count(*) INTO w FROM public.whatsapp_messages;
   expected_d:=CASE WHEN current_user='authenticated' AND i=1 THEN 2000 ELSE 0 END;
   expected_r:=CASE WHEN current_user='authenticated' AND i IN (1,2) THEN 1000 ELSE 0 END;
   expected_w:=CASE WHEN current_user='authenticated' AND i IN (1,2) THEN 15000 ELSE 0 END;
   IF (d,r,w) IS DISTINCT FROM (expected_d,expected_r,expected_w) THEN
     RAISE EXCEPTION 'Role % identity % got % % % expected % % %',current_user,i,d,r,w,expected_d,expected_r,expected_w;
   END IF;
 END LOOP;
END $$;
