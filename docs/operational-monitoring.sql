-- Etapa 2: instalação aditiva, somente após aprovação e validação.
-- Não altera agendas, filas, pedidos, pagamentos, histórico ou permissões existentes.
-- Ambas funções são leituras invoker e apenas o serviço autorizado pode executá-las.
BEGIN;
CREATE OR REPLACE FUNCTION public.ultrabrasa_read_recovery_work_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
SELECT jsonb_build_object(
 'webhooks', EXISTS(SELECT 1 FROM public.whatsapp_webhook_events WHERE processed_at IS NULL AND next_attempt_at<=now()),
 'flows', EXISTS(SELECT 1 FROM public.whatsapp_flow_runs WHERE (state='pending' AND due_at<=now()) OR (state='sending' AND updated_at<now()-interval '5 minutes')),
 'push', EXISTS(SELECT 1 FROM public.courier_push_jobs WHERE state='pending'),
 'service_returns', EXISTS(SELECT 1 FROM public.whatsapp_service_returns WHERE (state='pending' AND target_shift<=now()) OR (state IN ('queued','skipped') AND created_at<now()-interval '15 days')),
 'jobs', EXISTS(SELECT 1 FROM public.whatsapp_jobs WHERE (state='pending' AND next_attempt_at<=now()) OR (state='running' AND lease_until<now())) OR EXISTS(SELECT 1 FROM public.whatsapp_settings WHERE id=1 AND stock_exhausted_until<=now())
);
$function$;
REVOKE ALL ON FUNCTION public.ultrabrasa_read_recovery_work_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ultrabrasa_read_recovery_work_v1() TO service_role;

CREATE OR REPLACE FUNCTION public.ultrabrasa_read_operational_health_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
SELECT jsonb_build_object(
 'checked_at', now(),
 'database', (SELECT jsonb_build_object('connections', numbackends, 'max_connections', current_setting('max_connections')::integer, 'size_bytes',pg_database_size(current_database()),'cache_pct',round(100.0*blks_hit/nullif(blks_hit+blks_read,0),3),'commits',xact_commit,'rollbacks',xact_rollback,'stats_reset',stats_reset) FROM pg_catalog.pg_stat_database WHERE datname=current_database()),
 'pdv', (SELECT jsonb_build_object('revision',revision,'updated_at',updated_at) FROM public.pdv_state WHERE id=1),
 'queues', jsonb_build_object(
   'whatsapp_due',(SELECT count(*) FROM public.whatsapp_jobs WHERE state='pending' AND next_attempt_at<=now()),
   'whatsapp_unresolved',(SELECT count(*) FROM public.whatsapp_jobs WHERE state IN ('failed','unknown')),
   'webhooks_due',(SELECT count(*) FROM public.whatsapp_webhook_events WHERE processed_at IS NULL AND next_attempt_at<=now()),
   'flows_due',(SELECT count(*) FROM public.whatsapp_flow_runs WHERE state='pending' AND due_at<=now()),
   'flows_unresolved',(SELECT count(*) FROM public.whatsapp_flow_runs WHERE state IN ('failed','unknown')),
   'push_pending',(SELECT count(*) FROM public.courier_push_jobs WHERE state='pending'),
   'push_unresolved',(SELECT count(*) FROM public.courier_push_jobs WHERE state IN ('failed','unknown')),
   'external_due',(SELECT count(*) FROM public.external_delivery_outbox WHERE available_at<=now() AND (state IN ('pending','failed') OR (state='sending' AND leased_at<now()-interval '2 minutes'))),
   'receipts_pending',(SELECT count(*) FROM public.payment_receipts WHERE state IN ('review','unverified')),
   'deliveries_active',(SELECT count(*) FROM public.delivery_orders WHERE status NOT IN ('Entregue','Cancelado'))
 ),
 'robot', (SELECT jsonb_build_object('account_state',account_state,'auto_reply_enabled',auto_reply_enabled) FROM public.whatsapp_settings WHERE id=1)
);
$function$;
REVOKE ALL ON FUNCTION public.ultrabrasa_read_operational_health_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ultrabrasa_read_operational_health_v1() TO service_role;

COMMIT;
