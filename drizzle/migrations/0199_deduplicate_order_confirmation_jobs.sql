CREATE OR REPLACE FUNCTION public.guard_order_confirmation_job() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE oid text; suffix text; base text;
BEGIN
 IF NEW.dedup_key NOT LIKE 'accepted:%' THEN RETURN NEW; END IF;
 suffix=CASE WHEN NEW.dedup_key LIKE '%:pix-key' THEN ':pix-key' ELSE '' END;
 base=regexp_replace(substr(NEW.dedup_key,10),'^pdv:','');
 oid=coalesce(nullif(NEW.payload->>'orderId',''),regexp_replace(base,':pix-key$',''));
 IF oid='' THEN RETURN NEW; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('wa-order-confirmation:'||oid,0));
 IF EXISTS(SELECT 1 FROM public.whatsapp_jobs j WHERE j.dedup_key IN ('accepted:'||oid||suffix,'accepted:pdv:'||oid||suffix)) THEN RETURN NULL; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_order_confirmation_job() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER aa_guard_order_confirmation_job BEFORE INSERT ON public.whatsapp_jobs FOR EACH ROW EXECUTE FUNCTION public.guard_order_confirmation_job();