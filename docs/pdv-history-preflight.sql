-- Read-only diagnostic, not a migration. No record may be moved on this result.
-- 14-day terminal candidates; exclusions may overlap. Never run UPDATE/DELETE from this file.
WITH candidates AS (
 SELECT o, o->>'id' AS id, octet_length(o::text) AS bytes FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') o
 WHERE s.id=1 AND o->>'status' IN ('cancelado','pago','entregue','retirado') AND jsonb_typeof(o->'createdAt')='number'
 AND (o->>'createdAt')::numeric<extract(epoch FROM now()-interval '14 days')*1000
), flags AS (
 SELECT c.*,
 (o->>'status'='cancelado') AS cancelled,
 (o->>'status'<>'cancelado' AND NOT (o->>'status'='pago' OR coalesce(o->>'paymentStatus','')='pago')) AS payment_not_confirmed,
 (coalesce(nullif(o->>'balanceDue',''),'0') NOT IN ('0','0.0','0.00') OR coalesce(nullif(o->>'refundDue',''),'0') NOT IN ('0','0.0','0.00')) AS financial_balance,
 EXISTS(SELECT 1 FROM public.delivery_orders d WHERE d.order_id=c.id AND d.status NOT IN ('Entregue','Cancelado')) AS active_delivery,
 EXISTS(SELECT 1 FROM public.payment_receipts p WHERE p.order_id=c.id AND p.state IN ('review','unverified')) AS pending_receipt,
 EXISTS(SELECT 1 FROM public.external_delivery_outbox e WHERE e.order_id=c.id AND e.state IN ('pending','failed','sending')) AS external_pending,
 EXISTS(SELECT 1 FROM public.order_fiscal_issues f WHERE f.order_id=c.id) AS fiscal_link,
 EXISTS(SELECT 1 FROM public.team_settlement_entries t WHERE t.order_id=c.id AND NOT t.cancelled AND t.settled_amount<t.amount) AS open_settlement,
 EXISTS(SELECT 1 FROM public.whatsapp_jobs j WHERE j.payload->>'orderId'=c.id AND j.state IN ('pending','running','unknown','leased','sending')) AS pending_wa,
 EXISTS(SELECT 1 FROM public.whatsapp_order_requests w WHERE w.order_id=c.id AND w.status='awaiting_acceptance') AS awaiting_acceptance
 FROM candidates c
), final AS (SELECT *, NOT(cancelled OR payment_not_confirmed OR financial_balance OR active_delivery OR pending_receipt OR external_pending OR fiscal_link OR open_settlement OR pending_wa OR awaiting_acceptance) AS preliminary_eligible FROM flags)
 SELECT count(*) AS candidate_count, sum(bytes) AS candidate_bytes, count(*) FILTER (WHERE cancelled) AS cancelled_guard, count(*) FILTER(WHERE financial_balance OR payment_not_confirmed) AS financial_pending, count(*) FILTER(WHERE active_delivery) AS active_delivery, count(*) FILTER(WHERE pending_receipt) AS pending_receipt, count(*) FILTER(WHERE external_pending) AS external_pending, count(*) FILTER(WHERE fiscal_link) AS fiscal_link, count(*) FILTER(WHERE open_settlement) AS open_settlement, count(*) FILTER(WHERE pending_wa OR awaiting_acceptance) AS whatsapp_pending, count(*) FILTER(WHERE preliminary_eligible) AS preliminary_eligible, coalesce(sum(bytes) FILTER(WHERE preliminary_eligible),0) AS preliminary_bytes FROM final;
