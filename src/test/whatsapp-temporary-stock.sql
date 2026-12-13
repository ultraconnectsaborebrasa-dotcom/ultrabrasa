BEGIN;
DO $$
DECLARE u uuid; expiry timestamptz; s public.whatsapp_settings;
BEGIN
 SELECT user_id INTO u FROM public.user_roles WHERE role='admin' LIMIT 1;
 IF u IS NULL THEN RAISE EXCEPTION 'admin fixture required'; END IF;
 PERFORM set_config('request.jwt.claim.sub',u::text,true);
 expiry=public.set_whatsapp_stock_exhausted_three_hours();
 IF expiry IS DISTINCT FROM now()+interval '3 hours' THEN RAISE EXCEPTION 'duration must be three hours'; END IF;
 IF public.expire_whatsapp_stock_exhausted() THEN RAISE EXCEPTION 'must not expire early'; END IF;
 PERFORM public.set_whatsapp_stock_exhausted(true);
 SELECT * INTO s FROM public.whatsapp_settings WHERE id=1;
 IF s.stock_exhausted_until IS NOT NULL OR NOT (s.business->>'stockExhausted')::boolean THEN RAISE EXCEPTION 'manual closure must cancel timer and remain closed'; END IF;
 IF public.expire_whatsapp_stock_exhausted() THEN RAISE EXCEPTION 'manual closure must never expire'; END IF;
 expiry=public.set_whatsapp_stock_exhausted_three_hours();
 PERFORM public.set_whatsapp_auto_reply(false);
 IF EXISTS(SELECT 1 FROM public.whatsapp_settings WHERE id=1 AND stock_exhausted_until IS NOT NULL) THEN RAISE EXCEPTION 'robot off must cancel timer'; END IF;
 IF public.expire_whatsapp_stock_exhausted() THEN RAISE EXCEPTION 'robot must not reenable after manual off'; END IF;
 expiry=public.set_whatsapp_stock_exhausted_three_hours();
 UPDATE public.whatsapp_settings SET stock_exhausted_until=now() WHERE id=1;
 IF NOT public.expire_whatsapp_stock_exhausted() THEN RAISE EXCEPTION 'must expire at deadline'; END IF;
 SELECT * INTO s FROM public.whatsapp_settings WHERE id=1;
 IF s.stock_exhausted_until IS NOT NULL OR (s.business->>'stockExhausted')::boolean OR NOT s.auto_reply_enabled THEN RAISE EXCEPTION 'normal robot must be restored'; END IF;
 IF public.expire_whatsapp_stock_exhausted() THEN RAISE EXCEPTION 'expiration must be idempotent'; END IF;
END $$;
ROLLBACK;
