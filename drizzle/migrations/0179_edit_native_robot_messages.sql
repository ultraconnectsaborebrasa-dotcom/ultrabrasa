CREATE OR REPLACE FUNCTION public.save_wa_robot_message(p_key text,p_text text,p_keywords jsonb) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente administrador'; END IF;
IF p_key NOT IN ('lunch-opening','lunch-reminder','night-opening','night-preparation','night-menu','afternoon-opening','afternoon-menu','afternoon-reminder','lunch-closed','closing','stock','location','delivery-time') OR length(trim(p_text)) NOT BETWEEN 1 AND 4000 OR jsonb_typeof(p_keywords) <> 'array' OR jsonb_array_length(p_keywords)>20 THEN RAISE EXCEPTION 'Mensagem inválida'; END IF;
IF EXISTS(SELECT 1 FROM jsonb_array_elements(p_keywords) k WHERE jsonb_typeof(k)<>'string' OR length(trim(k#>>'{}')) NOT BETWEEN 1 AND 100) THEN RAISE EXCEPTION 'Palavra-chave inválida'; END IF;
UPDATE public.whatsapp_settings SET business=jsonb_set(coalesce(business,'{}'::jsonb),'{robotMessages}',coalesce(business->'robotMessages','{}'::jsonb)||jsonb_build_object(p_key,jsonb_build_object('text',trim(p_text),'keywords',p_keywords))),updated_at=now() WHERE id=1;
IF NOT FOUND THEN RAISE EXCEPTION 'Configuração não encontrada'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.save_wa_robot_message(text,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.save_wa_robot_message(text,text,jsonb) TO authenticated,service_role;