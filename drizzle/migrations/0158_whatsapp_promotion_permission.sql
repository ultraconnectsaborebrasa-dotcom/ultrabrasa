CREATE TABLE public.whatsapp_promotion_permissions (
 phone text PRIMARY KEY,
 invitation_job_id text,
 invitation_text text NOT NULL DEFAULT '',
 invitation_message_id text,
 invited_at timestamptz,
 decision text CHECK (decision IN ('accepted','declined','revoked')),
 response_message_id text,
 response_text text,
 response_at timestamptz
);
GRANT SELECT ON public.whatsapp_promotion_permissions TO authenticated;
GRANT ALL ON public.whatsapp_promotion_permissions TO service_role;
ALTER TABLE public.whatsapp_promotion_permissions ENABLE ROW LEVEL SECURITY;
CREATE POLICY promotion_permissions_admin_read ON public.whatsapp_promotion_permissions FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE FUNCTION public.wa_prepare_promotion_invitation(_phone text,_job text,_text text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text=public.normalize_phone(_phone); r public.whatsapp_promotion_permissions; j public.whatsapp_jobs; c public.whatsapp_conversations;
BEGIN
 IF p IS NULL OR length(_text) NOT BETWEEN 20 AND 1000 THEN RETURN false; END IF;
 SELECT * INTO j FROM public.whatsapp_jobs WHERE id::text=_job AND phone=_phone AND kind='text';
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=_phone;
 IF j.id IS NULL OR NOT coalesce((j.payload->>'automatic')::boolean,false) OR c.last_inbound_at IS NULL OR c.last_inbound_at<now()-interval '24 hours' OR c.automation_paused OR c.order_confirmed_at IS NOT NULL OR c.assigned_to IS NOT NULL THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.whatsapp_settings WHERE id=1 AND auto_reply_enabled AND account_state='ok') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p,98121));
 IF EXISTS(SELECT 1 FROM public.pdv_customers WHERE phone IN (p,_phone) AND promotion_consent) THEN RETURN false; END IF;
 INSERT INTO public.whatsapp_promotion_permissions(phone,invitation_job_id,invitation_text) VALUES(p,_job,_text) ON CONFLICT(phone) DO NOTHING;
 SELECT * INTO r FROM public.whatsapp_promotion_permissions WHERE phone=p;
 RETURN r.decision IS NULL AND r.invitation_job_id=_job;
END $$;
CREATE FUNCTION public.wa_record_promotion_invitation(_phone text,_job text,_provider_id text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE public.whatsapp_promotion_permissions p SET invitation_message_id=m.wa_message_id,invited_at=m.provider_at FROM public.whatsapp_messages m
 WHERE p.phone=public.normalize_phone(_phone) AND p.invitation_job_id=_job AND m.phone=_phone AND m.direction='out' AND m.reply_to=_job AND m.wa_message_id=_provider_id AND m.status IN ('accepted','sent','delivered','read') AND position(p.invitation_text IN m.body)>0 AND p.invitation_message_id IS NULL;
END $$;
CREATE FUNCTION public.wa_record_promotion_choice(_phone text,_inbound_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text=public.normalize_phone(_phone); m public.whatsapp_messages; r public.whatsapp_promotion_permissions; cmd text; choice text; nm text;
BEGIN
 SELECT * INTO m FROM public.whatsapp_messages WHERE wa_message_id=_inbound_id AND phone=_phone AND direction='in' AND source='customer' AND kind='text';
 IF m.id IS NULL OR p IS NULL THEN RETURN false; END IF;
 cmd=regexp_replace(lower(translate(btrim(m.body),'áàâãéêíóôõúç','aaaaeeiooouc')),'[[:space:]]+',' ','g');
 choice=CASE cmd WHEN 'quero promocoes' THEN 'accepted' WHEN 'nao quero promocoes' THEN 'declined' WHEN 'sair promocoes' THEN 'revoked' ELSE NULL END;
 IF choice IS NULL THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p,98121));
 SELECT * INTO r FROM public.whatsapp_promotion_permissions WHERE phone=p FOR UPDATE;
 IF choice='accepted' AND r.invitation_job_id IS NOT NULL AND r.invitation_message_id IS NULL THEN
  SELECT wa_message_id,provider_at INTO r.invitation_message_id,r.invited_at FROM public.whatsapp_messages WHERE phone=_phone AND direction='out' AND reply_to=r.invitation_job_id AND status IN ('accepted','sent','delivered','read') AND position(r.invitation_text IN body)>0 ORDER BY provider_at DESC LIMIT 1;
 END IF;
 IF choice='accepted' AND (r.invitation_message_id IS NULL OR m.provider_at<r.invited_at) THEN RETURN true; END IF;
 IF r.response_message_id=_inbound_id OR (r.response_at IS NOT NULL AND (m.provider_at<r.response_at OR (m.provider_at=r.response_at AND (choice='accepted' OR r.decision<>'accepted')))) THEN RETURN true; END IF;
 INSERT INTO public.whatsapp_promotion_permissions(phone,decision,response_message_id,response_text,response_at) VALUES(p,choice,_inbound_id,m.body,m.provider_at)
 ON CONFLICT(phone) DO UPDATE SET decision=EXCLUDED.decision,response_message_id=EXCLUDED.response_message_id,response_text=EXCLUDED.response_text,response_at=EXCLUDED.response_at,invitation_message_id=coalesce(whatsapp_promotion_permissions.invitation_message_id,r.invitation_message_id),invited_at=coalesce(whatsapp_promotion_permissions.invited_at,r.invited_at);
 SELECT name INTO nm FROM public.whatsapp_conversations WHERE phone=_phone;
 IF choice='accepted' THEN
  INSERT INTO public.pdv_customers(phone,name,profile_name,promotion_consent,consent_at) VALUES(p,coalesce(nm,''),nm,true,m.provider_at)
  ON CONFLICT(phone) DO UPDATE SET promotion_consent=true,consent_at=EXCLUDED.consent_at,updated_at=now();
 END IF;
 UPDATE public.pdv_customers SET promotion_consent=(choice='accepted'),consent_at=CASE WHEN choice='accepted' THEN m.provider_at ELSE consent_at END,updated_at=now() WHERE phone IN (p,_phone);
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.wa_prepare_promotion_invitation(text,text,text),public.wa_record_promotion_invitation(text,text,text),public.wa_record_promotion_choice(text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_prepare_promotion_invitation(text,text,text),public.wa_record_promotion_invitation(text,text,text),public.wa_record_promotion_choice(text,text) TO service_role;