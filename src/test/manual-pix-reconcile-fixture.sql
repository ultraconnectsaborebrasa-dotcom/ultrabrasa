-- Disposable postgres fixture, not production.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT 'service_role'::text $$;
CREATE FUNCTION public.wa_staff() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT auth.uid()='00000000-0000-0000-0000-000000000001'::uuid $$;
CREATE FUNCTION public.normalize_phone(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$ SELECT nullif(regexp_replace(p,'\D','','g'),'') $$;
CREATE TABLE public.profiles(id uuid,display_name text);
CREATE TABLE public.pdv_state(id integer PRIMARY KEY,data jsonb,revision bigint DEFAULT 0,updated_at timestamptz);
CREATE TABLE public.delivery_orders(order_id text,phone text);
CREATE TABLE public.whatsapp_order_requests(id uuid PRIMARY KEY,order_id text,phone text,status text,created_at timestamptz,quoted_total numeric,request jsonb);
CREATE TABLE public.whatsapp_messages(id uuid PRIMARY KEY,phone text,direction text);
CREATE TABLE public.whatsapp_settings(id integer,business jsonb);
CREATE TABLE public.whatsapp_conversations(phone text,attendance_status text,awaiting_since timestamptz);
CREATE TABLE public.payment_receipts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),message_id uuid,phone text,request_id uuid,order_id text,
 storage_path text,file_hash text,transaction_id text,evidence jsonb,state text NOT NULL CHECK(state IN ('review','unverified','confirmed','corrected')),reason text,
 amount numeric DEFAULT 0,received_at timestamptz DEFAULT now(),reviewed_at timestamptz,reviewed_by uuid);
CREATE TABLE public.payment_receipt_events(receipt_id uuid,action text,reason text,actor uuid,actor_name text);
CREATE FUNCTION public.close_receipts_for_paid_orders() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
CREATE TRIGGER close_receipts_for_paid_orders AFTER UPDATE ON public.pdv_state FOR EACH ROW EXECUTE FUNCTION public.close_receipts_for_paid_orders();
INSERT INTO public.pdv_state VALUES(1,jsonb_build_object('orders','[]'::jsonb),0,now());
