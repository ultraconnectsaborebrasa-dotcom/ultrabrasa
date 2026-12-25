CREATE OR REPLACE FUNCTION public.save_wa_robot_message_media(p_key text,p_text text,p_keywords jsonb,p_media jsonb DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administrador'; END IF;
IF p_key IS NULL OR p_key NOT IN ('lunch-opening','lunch-reminder','night-opening','night-reminder','night-preparation','night-menu','afternoon-opening','afternoon-menu','afternoon-reminder','lunch-closed','closing','stock','stock-sabbath','location','delivery-time') OR p_text IS NULL OR length(trim(p_text)) NOT BETWEEN 1 AND 4000 OR p_keywords IS NULL OR jsonb_typeof(p_keywords)<>'array' OR jsonb_array_length(p_keywords)>20 THEN RAISE EXCEPTION 'Mensagem inválida'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_keywords) k WHERE jsonb_typeof(k)<>'string' OR length(trim(k#>>'{}')) NOT BETWEEN 1 AND 100) THEN RAISE EXCEPTION 'Palavra-chave inválida'; END IF;
IF p_media IS NOT NULL AND p_media <> 'null'::jsonb THEN
IF p_key NOT IN ('stock','stock-sabbath') OR jsonb_typeof(p_media)<>'object' OR coalesce(p_media->>'kind','') NOT IN ('image','audio','video') OR coalesce(p_media->>'path','') !~ '^flows/[a-zA-Z0-9-]+\.(jpg|png|mp3|ogg|m4a|mp4|3gp)$' THEN RAISE EXCEPTION 'Arquivo inválido'; END IF;
IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='whatsapp-flow-media' AND name=p_media->>'path') THEN RAISE EXCEPTION 'Arquivo não encontrado'; END IF;
END IF;
UPDATE public.whatsapp_settings SET business=jsonb_set(coalesce(business,'{}'::jsonb),'{robotMessages}',coalesce(business->'robotMessages','{}'::jsonb)||jsonb_build_object(p_key,jsonb_build_object('text',trim(p_text),'keywords',p_keywords,'media',p_media))),updated_at=now() WHERE id=1;
IF NOT FOUND THEN RAISE EXCEPTION 'Configuração não encontrada'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_wa_robot_message_media(text,text,jsonb,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_wa_robot_message_media(text,text,jsonb,jsonb) TO authenticated,service_role;