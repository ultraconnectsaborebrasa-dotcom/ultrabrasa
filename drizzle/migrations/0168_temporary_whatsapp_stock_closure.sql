ALTER TABLE public.whatsapp_settings ADD COLUMN stock_exhausted_until timestamptz;
DO $$ DECLARE s text; BEGIN
 s=pg_get_functiondef('public.set_whatsapp_auto_reply(boolean)'::regprocedure);
 IF position('SET auto_reply_enabled = _enabled,' IN s)=0 THEN RAISE EXCEPTION 'Auto-reply definition changed'; END IF;
 EXECUTE replace(s,'SET auto_reply_enabled = _enabled,','SET stock_exhausted_until = NULL, auto_reply_enabled = _enabled,');
 s=pg_get_functiondef('public.set_whatsapp_stock_exhausted(boolean)'::regprocedure);
 IF position('SET business = jsonb_set' IN s)=0 THEN RAISE EXCEPTION 'Stock definition changed'; END IF;
 EXECUTE replace(s,'SET business = jsonb_set','SET stock_exhausted_until = NULL, business = jsonb_set');
END $$;
CREATE FUNCTION public.set_whatsapp_stock_exhausted_three_hours() RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE expires timestamptz=now()+interval '3 hours';
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão para alterar o aviso de estoque'; END IF;
 PERFORM public.set_whatsapp_stock_exhausted(true);
 UPDATE public.whatsapp_settings SET stock_exhausted_until=expires WHERE id=1;
 RETURN expires;
END $$;
CREATE FUNCTION public.expire_whatsapp_stock_exhausted() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.whatsapp_settings;
BEGIN
 SELECT * INTO s FROM public.whatsapp_settings WHERE id=1 AND stock_exhausted_until<=now() FOR UPDATE;
 IF s.id IS NULL THEN RETURN false; END IF;
 UPDATE public.whatsapp_settings SET stock_exhausted_until=NULL,business=jsonb_set(coalesce(business,'{}'),'{stockExhausted}','false',true),auto_reply_enabled=true,updated_at=now() WHERE id=1;
 UPDATE public.whatsapp_jobs SET state='cancelled',processing_error='Encerramento temporário terminou; aguarde novas mensagens',completed_at=now() WHERE state='pending' AND dedup_key LIKE 'stock-exhausted:%' AND coalesce(payload->>'automatic','false')='true';
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_whatsapp_stock_exhausted_three_hours(),public.expire_whatsapp_stock_exhausted() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_whatsapp_stock_exhausted_three_hours() TO authenticated;
GRANT EXECUTE ON FUNCTION public.expire_whatsapp_stock_exhausted() TO service_role;