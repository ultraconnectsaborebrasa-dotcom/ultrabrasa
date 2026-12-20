CREATE OR REPLACE FUNCTION public.wa_is_stock_closure_reply(_source text,_body text,_job_key text,_automatic boolean) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(_source='auto' AND ((coalesce(_automatic,false) AND coalesce(_job_key,'') LIKE 'stock-exhausted:%') OR coalesce(_body,'') LIKE 'Infelizmente, hoje já encerramos nossos atendimentos!%' OR coalesce(_body,'') LIKE 'Olá! 😊 Estamos fora do horário de atendimento, pois dedicamos o sábado%'),false);
$$;
REVOKE ALL ON FUNCTION public.wa_is_stock_closure_reply(text,text,text,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.wa_is_stock_closure_reply(text,text,text,boolean) TO service_role;
CREATE OR REPLACE FUNCTION public.wa_service_return_allowed(_id uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $function$
 SELECT coalesce(EXISTS(SELECT 1 FROM public.whatsapp_service_returns r JOIN public.whatsapp_conversations c ON c.phone=r.phone CROSS JOIN public.whatsapp_settings s
 WHERE r.id=_id AND s.id=1 AND r.state IN ('pending','queued')
 AND public.wa_service_return_window(r.target_shift,r.inbound_at,now())
 AND s.auto_reply_enabled AND s.account_state='ok' AND NOT coalesce((s.business->>'stockExhausted')::boolean,false) AND NOT coalesce((s.business->>'circuitPaused')::boolean,false)
 AND NOT c.automation_paused AND c.assigned_to IS NULL AND c.attendance_status<>'finished' AND c.last_inbound_at=r.inbound_at
 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_order_requests q WHERE q.phone=r.phone AND (q.status='awaiting_acceptance' OR (q.status='accepted' AND EXISTS(SELECT 1 FROM public.pdv_state p CROSS JOIN LATERAL jsonb_array_elements(p.data->'orders') o WHERE p.id=1 AND o->>'id'=q.order_id AND coalesce(o->>'status','') NOT IN ('entregue','retirado','cancelado')))))
 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_messages m LEFT JOIN public.whatsapp_jobs j ON j.id::text=m.reply_to AND j.phone=m.phone AND j.kind='text'
 WHERE m.phone=r.phone AND m.direction='out' AND m.created_at>=r.inbound_at AND m.status IN ('accepted','sent','delivered','read') AND m.wa_message_id IS NOT NULL AND m.reply_to IS DISTINCT FROM r.job_id::text
 AND NOT public.wa_is_stock_closure_reply(m.source,m.body,j.dedup_key,coalesce((j.payload->>'automatic')='true',false)))
 ),false);
$function$;