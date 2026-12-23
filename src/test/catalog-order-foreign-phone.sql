-- A public catalog order must not pause, reset or restage an existing conversation; everything rolls back.
DO $$
DECLARE d text; c public.whatsapp_conversations; p text:='5573000000097'; q text:='5573000000096';
BEGIN
 IF has_function_privilege('anon','public.delivery_marmita_quantity(text)','execute') OR has_function_privilege('authenticated','public.delivery_marmita_quantity(text)','execute') THEN RAISE EXCEPTION 'marmita count must stay internal'; END IF;
 d:=pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 d:=replace(d,'public.catalog_place_order(','pg_temp.catalog_phone_test(');
 d:=replace(d,'now()','timestamptz ''2026-12-19 14:00:00+00''');
 d:=replace(d,'nextval(''public.catalog_order_code_seq'')','999999998');
 EXECUTE d;
 UPDATE public.whatsapp_settings SET business=jsonb_set(business,'{stockExhausted}','false') WHERE id=1;
 UPDATE public.catalog_settings SET config=jsonb_set(config,'{dailyOffer,active}','true') WHERE id=1;
 INSERT INTO public.whatsapp_conversations(phone,name,attendance_status,draft,draft_version) VALUES(p,'Vítima','in_service','{"items":[{"productId":"x","qty":1}]}',4);
 PERFORM pg_temp.catalog_phone_test(gen_random_uuid(),jsonb_build_object('channel','daily-menu','customer','Outro','phone',p,'type','Retirada','payment','Pix','items','[{"productId":"product-marmita-completa","qty":1}]'::jsonb));
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=p;
 IF c.automation_paused OR c.order_confirmed_at IS NOT NULL OR c.draft='{}'::jsonb OR c.draft_version<>4 OR c.attendance_status<>'in_service' OR c.name<>'Vítima' THEN RAISE EXCEPTION 'existing conversation was changed: %',to_jsonb(c); END IF;
 DELETE FROM public.whatsapp_order_requests WHERE phone=p; -- frees the fixed test code
 PERFORM pg_temp.catalog_phone_test(gen_random_uuid(),jsonb_build_object('channel','daily-menu','customer','Novo','phone',q,'type','Retirada','payment','Pix','items','[{"productId":"product-marmita-completa","qty":1}]'::jsonb));
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=q;
 IF NOT c.automation_paused OR c.automation_pause_reason<>'order_confirmed' OR c.order_confirmed_at IS NULL THEN RAISE EXCEPTION 'new conversation must start silenced: %',to_jsonb(c); END IF;
 RAISE EXCEPTION USING ERRCODE='ZX001', MESSAGE='ok';
EXCEPTION WHEN SQLSTATE 'ZX001' THEN RAISE NOTICE 'catalog foreign phone: passed';
END $$;
