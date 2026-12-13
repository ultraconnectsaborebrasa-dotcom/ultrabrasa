CREATE OR REPLACE FUNCTION public.wa_prepare_promotion_invitation(_phone text,_job text,_text text) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ SELECT false $$;
CREATE FUNCTION public.wa_prepare_manual_promotion_invitation(_phone text,_key text,_text text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text=public.normalize_phone(_phone); r public.whatsapp_promotion_permissions;
BEGIN
 IF p IS NULL OR _key NOT LIKE 'manual-promotion:%' OR length(_text) NOT BETWEEN 20 AND 1000 THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.whatsapp_conversations WHERE phone=_phone AND last_inbound_at>=now()-interval '24 hours') OR NOT EXISTS(SELECT 1 FROM public.whatsapp_settings WHERE id=1 AND account_state='ok') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p,98121));
 INSERT INTO public.whatsapp_promotion_permissions(phone,invitation_job_id,invitation_text) VALUES(p,_key,_text)
 ON CONFLICT(phone) DO UPDATE SET invitation_job_id=EXCLUDED.invitation_job_id,invitation_text=EXCLUDED.invitation_text
 WHERE whatsapp_promotion_permissions.decision IS NULL AND whatsapp_promotion_permissions.invitation_message_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE phone=_phone AND direction='out' AND reply_to=whatsapp_promotion_permissions.invitation_job_id);
 SELECT * INTO r FROM public.whatsapp_promotion_permissions WHERE phone=p;
 RETURN r.decision IS NULL AND r.invitation_message_id IS NULL AND r.invitation_job_id=_key;
END $$;
REVOKE ALL ON FUNCTION public.wa_prepare_manual_promotion_invitation(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_prepare_manual_promotion_invitation(text,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.wa_record_promotion_choice(_phone text,_inbound_id text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text=public.normalize_phone(_phone); a text; m public.whatsapp_messages; r public.whatsapp_promotion_permissions; cmd text; choice text; nm text; simple boolean;
BEGIN
 a=CASE WHEN p ~ '^55[0-9]{2}9[0-9]{8}$' THEN substr(p,1,4)||substr(p,6) ELSE p END;
 SELECT * INTO m FROM public.whatsapp_messages WHERE wa_message_id=_inbound_id AND phone=_phone AND direction='in' AND source='customer' AND kind='text';
 IF m.id IS NULL OR p IS NULL THEN RETURN false; END IF;
 cmd=regexp_replace(translate(lower(btrim(m.body)),'áàâãéêíóôõúç','aaaaeeiooouc'),'[[:space:]]+',' ','g');
 simple=cmd IN ('sim','nao');
 choice=CASE cmd WHEN 'sim' THEN 'accepted' WHEN 'nao' THEN 'declined' WHEN 'quero promocoes' THEN 'accepted' WHEN 'nao quero promocoes' THEN 'declined' WHEN 'sair promocoes' THEN 'revoked' ELSE NULL END;
 IF choice IS NULL THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p,98121));
 SELECT * INTO r FROM public.whatsapp_promotion_permissions WHERE phone=p FOR UPDATE;
 IF r.invitation_job_id IS NOT NULL AND r.invitation_message_id IS NULL THEN
  SELECT wa_message_id,provider_at INTO r.invitation_message_id,r.invited_at FROM public.whatsapp_messages WHERE phone=_phone AND direction='out' AND reply_to=r.invitation_job_id AND status IN ('accepted','sent','delivered','read') AND position(r.invitation_text IN body)>0 ORDER BY provider_at DESC LIMIT 1;
 END IF;
 IF simple THEN
  IF r.response_message_id=_inbound_id THEN RETURN true; END IF;
  IF r.decision IS NOT NULL OR r.invitation_job_id NOT LIKE 'manual-promotion:%' OR r.invitation_message_id IS NULL OR m.provider_at<r.invited_at OR m.provider_at>r.invited_at+interval '24 hours' THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE phone=_phone AND direction='out' AND status IN ('accepted','sent','delivered','read') AND provider_at>=r.invited_at AND wa_message_id IS DISTINCT FROM r.invitation_message_id AND provider_at<=m.provider_at) THEN RETURN false; END IF;
  IF EXISTS(SELECT 1 FROM public.whatsapp_messages WHERE phone=_phone AND direction='in' AND provider_at>r.invited_at AND provider_at<m.provider_at AND wa_message_id<>_inbound_id) THEN RETURN false; END IF;
 END IF;
 IF choice='accepted' AND (r.invitation_message_id IS NULL OR m.provider_at<r.invited_at) THEN RETURN true; END IF;
 IF r.response_message_id=_inbound_id OR (r.response_at IS NOT NULL AND (m.provider_at<r.response_at OR (m.provider_at=r.response_at AND (choice='accepted' OR r.decision<>'accepted')))) THEN RETURN true; END IF;
 INSERT INTO public.whatsapp_promotion_permissions(phone,decision,response_message_id,response_text,response_at) VALUES(p,choice,_inbound_id,m.body,m.provider_at)
 ON CONFLICT(phone) DO UPDATE SET decision=EXCLUDED.decision,response_message_id=EXCLUDED.response_message_id,response_text=EXCLUDED.response_text,response_at=EXCLUDED.response_at,invitation_message_id=coalesce(whatsapp_promotion_permissions.invitation_message_id,r.invitation_message_id),invited_at=coalesce(whatsapp_promotion_permissions.invited_at,r.invited_at);
 SELECT name INTO nm FROM public.whatsapp_conversations WHERE phone=_phone;
 IF choice='accepted' AND NOT EXISTS(SELECT 1 FROM public.pdv_customers WHERE phone IN (p,a,_phone)) THEN
  INSERT INTO public.pdv_customers(phone,name,profile_name,promotion_consent,consent_at) VALUES(p,coalesce(nm,''),nm,true,m.provider_at) ON CONFLICT(phone) DO UPDATE SET promotion_consent=true,consent_at=EXCLUDED.consent_at,updated_at=now();
 END IF;
 UPDATE public.pdv_customers SET promotion_consent=(choice='accepted'),consent_at=CASE WHEN choice='accepted' THEN m.provider_at ELSE consent_at END,updated_at=now() WHERE phone IN (p,a,_phone);
 RETURN true;
END $$;