CREATE OR REPLACE FUNCTION public.wa_prepare_promotion_invitation(_phone text,_job text,_text text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE p text=public.normalize_phone(_phone); a text; r public.whatsapp_promotion_permissions; j public.whatsapp_jobs; c public.whatsapp_conversations;
BEGIN
 IF p IS NULL OR length(_text) NOT BETWEEN 20 AND 1000 THEN RETURN false; END IF;
 a=CASE WHEN p ~ '^55[0-9]{2}9[0-9]{8}$' THEN substr(p,1,4)||substr(p,6) ELSE p END;
 SELECT * INTO j FROM public.whatsapp_jobs WHERE id::text=_job AND phone=_phone AND kind='text';
 SELECT * INTO c FROM public.whatsapp_conversations WHERE phone=_phone;
 IF j.id IS NULL OR j.dedup_key NOT LIKE 'accepted:%' OR j.dedup_key LIKE '%:pix-key' OR c.last_inbound_at IS NULL OR c.last_inbound_at<now()-interval '24 hours' OR (c.automation_paused AND c.automation_pause_reason IS DISTINCT FROM 'order_confirmed') THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.whatsapp_order_requests q WHERE q.status='accepted' AND ((j.payload->>'orderId' IS NOT NULL AND q.order_id=j.payload->>'orderId') OR (j.payload->>'requestId' IS NOT NULL AND q.id::text=j.payload->>'requestId'))) THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.whatsapp_settings WHERE id=1 AND auto_reply_enabled AND account_state='ok') THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p,98121));
 IF EXISTS(SELECT 1 FROM public.pdv_customers WHERE phone IN (p,a,_phone) AND promotion_consent) THEN RETURN false; END IF;
 INSERT INTO public.whatsapp_promotion_permissions(phone,invitation_job_id,invitation_text) VALUES(p,_job,_text)
 ON CONFLICT(phone) DO UPDATE SET invitation_job_id=EXCLUDED.invitation_job_id,invitation_text=EXCLUDED.invitation_text
 WHERE whatsapp_promotion_permissions.decision IS NULL AND whatsapp_promotion_permissions.invitation_message_id IS NULL
 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages m WHERE m.phone=_phone AND m.direction='out' AND m.reply_to=whatsapp_promotion_permissions.invitation_job_id AND m.status IN ('accepted','sent','delivered','read') AND position(whatsapp_promotion_permissions.invitation_text IN m.body)>0);
 SELECT * INTO r FROM public.whatsapp_promotion_permissions WHERE phone=p;
 RETURN r.decision IS NULL AND r.invitation_message_id IS NULL AND r.invitation_job_id=_job;
END $$;
REVOKE ALL ON FUNCTION public.wa_prepare_promotion_invitation(text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_prepare_promotion_invitation(text,text,text) TO service_role;