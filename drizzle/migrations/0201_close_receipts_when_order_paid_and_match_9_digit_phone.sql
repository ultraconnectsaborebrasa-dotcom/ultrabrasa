CREATE OR REPLACE FUNCTION public.close_receipts_for_paid_orders()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  actor uuid := auth.uid();
  actor_label text;
BEGIN
  SELECT coalesce(nullif(trim(display_name),''),'Equipe') INTO actor_label FROM public.profiles WHERE id=actor;
  actor_label := coalesce(actor_label,'Equipe');

  -- 1. Close pending receipts already linked by order_id or request_id whose order is paid.
  WITH paid_orders AS (
    SELECT o->>'id' AS oid, o->>'number' AS num
    FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) o
    WHERE o->>'status'<>'cancelado'
      AND (o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o->'payments','[]'::jsonb))>0)
  ),
  direct_closed AS (
    UPDATE public.payment_receipts r
    SET state='confirmed',
        reviewed_at=now(),
        reviewed_by=coalesce(r.reviewed_by,actor),
        order_id=coalesce(r.order_id, po.oid),
        reason='Pedido marcado como pago no PDV'
    FROM paid_orders po
    LEFT JOIN public.whatsapp_order_requests q ON q.order_id=po.oid
    WHERE r.state IN ('review','unverified')
      AND (r.order_id=po.oid OR (r.order_id IS NULL AND r.request_id IS NOT NULL AND r.request_id=q.id))
    RETURNING r.id, po.num
  )
  INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  SELECT c.id,'Comprovante encerrado pela baixa da comanda','Comanda #'||c.num||' paga no PDV',actor,actor_label
  FROM direct_closed c;

  IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN
    RETURN NEW;
  END IF;

  -- 2. For orders newly marked paid in this update, close unlinked pending receipts from the same normalized phone (48h window).
  WITH newly AS (
    SELECT
      n.value->>'id' AS id,
      n.value->>'number' AS num,
      public.normalize_phone(
        coalesce(
          nullif(trim(n.value->>'customerPhone'),''),
          (SELECT nullif(trim(d.phone),'') FROM public.delivery_orders d WHERE d.order_id=n.value->>'id' LIMIT 1),
          (SELECT nullif(trim(q.phone),'') FROM public.whatsapp_order_requests q WHERE q.order_id=n.value->>'id' LIMIT 1)
        )
      ) AS ph
    FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n
    WHERE n.value->>'status'<>'cancelado'
      AND (n.value->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(n.value->'payments','[]'::jsonb))>0)
      AND n.value->>'id' NOT IN (
        SELECT o.value->>'id'
        FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb)) o
        WHERE o.value->>'id' IS NOT NULL
          AND (o.value->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o.value->'payments','[]'::jsonb))>0)
      )
  ),
  matched AS (
    SELECT DISTINCT ON (r2.id) r2.id AS rid, nw.id, nw.num
    FROM newly nw
    JOIN public.payment_receipts r2
      ON r2.state IN ('review','unverified')
     AND r2.order_id IS NULL
     AND r2.received_at >= now() - interval '48 hours'
     AND public.normalize_phone(r2.phone) = nw.ph
    WHERE nw.ph IS NOT NULL AND nw.ph <> ''
      AND NOT EXISTS (
        SELECT 1 FROM public.whatsapp_order_requests q
        WHERE q.id=r2.request_id AND q.order_id IS NOT NULL AND q.order_id<>nw.id
      )
    ORDER BY r2.id, nw.num
  ),
  closed AS (
    UPDATE public.payment_receipts r
    SET state='confirmed',
        reviewed_at=now(),
        reviewed_by=coalesce(r.reviewed_by,actor),
        order_id=m.id,
        reason='Baixa da comanda #'||m.num||' no PDV'
    FROM matched m
    WHERE r.id=m.rid AND r.state IN ('review','unverified')
    RETURNING r.id, m.num
  )
  INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor,actor_name)
  SELECT c.id,'Comprovante encerrado pela baixa da comanda','Comanda #'||c.num||' paga no PDV',actor,actor_label
  FROM closed c;

  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.record_payment_receipt(
  _message uuid,
  _path text,
  _hash text,
  _evidence jsonb,
  _request uuid,
  _compatible boolean,
  _reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  mid public.whatsapp_messages;
  r public.whatsapp_order_requests;
  rid uuid;
  duplicate boolean;
  total numeric;
  s jsonb;
  o jsonb;
  paid_order jsonb;
  has_unpaid_order boolean := false;
  enabled boolean;
  final_state text := 'review';
  norm_phone text;
  linked_order_id text;
  reviewed_ts timestamptz := NULL;
BEGIN
  IF auth.role()<>'service_role' THEN RAISE EXCEPTION 'Sem permissão'; END IF;
  PERFORM pg_advisory_xact_lock(742019);
  SELECT id INTO rid FROM public.payment_receipts WHERE message_id=_message;
  IF rid IS NOT NULL THEN RETURN rid; END IF;
  SELECT * INTO mid FROM public.whatsapp_messages WHERE id=_message AND direction='in';
  IF mid.id IS NULL THEN RAISE EXCEPTION 'Mensagem inválida'; END IF;

  norm_phone := public.normalize_phone(mid.phone);
  SELECT EXISTS(
    SELECT 1 FROM public.payment_receipts
    WHERE (file_hash=_hash AND _hash IS NOT NULL)
       OR (transaction_id=nullif(_evidence->>'transactionId','') AND transaction_id IS NOT NULL)
  ) INTO duplicate;

  SELECT * INTO r
  FROM public.whatsapp_order_requests
  WHERE id=_request
    AND (phone=mid.phone OR (norm_phone IS NOT NULL AND public.normalize_phone(phone)=norm_phone))
  FOR UPDATE;

  SELECT data INTO s FROM public.pdv_state WHERE id=1 FOR UPDATE;
  IF r.order_id IS NOT NULL THEN
    SELECT value INTO o FROM jsonb_array_elements(coalesce(s->'orders','[]'::jsonb)) WHERE value->>'id'=r.order_id;
  END IF;
  SELECT coalesce((business->>'autoReceiptPayment')::boolean,false) INTO enabled FROM public.whatsapp_settings WHERE id=1;
  total := coalesce(r.quoted_total,0);
  linked_order_id := r.order_id;

  IF r.id IS NULL OR duplicate OR r.status NOT IN ('awaiting_acceptance','accepted') OR o->>'status'='cancelado'
     OR coalesce(r.request->'delivery'->>'paymentMethod',r.request->>'payment') IS DISTINCT FROM 'Pix'
     OR _evidence->>'state' IS DISTINCT FROM 'completed'
     OR _evidence->>'isPixReceipt' IS DISTINCT FROM 'true'
     OR nullif(_evidence->>'amount','')::numeric IS DISTINCT FROM total
     OR nullif(_evidence->>'transactionId','') IS NULL
     OR _path IS NULL OR _hash IS NULL THEN
    _compatible := false;
  END IF;

  -- If the linked order is already paid in PDV, auto-close this receipt without creating a duplicate payment.
  IF o IS NOT NULL AND o->>'status'<>'cancelado'
     AND (o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o->'payments','[]'::jsonb))>0) THEN
    _compatible := false;
    final_state := 'confirmed';
    reviewed_ts := now();
    _reason := 'Pedido já pago no PDV';
  ELSIF r.id IS NULL AND NOT duplicate AND norm_phone IS NOT NULL THEN
    -- If there is no open unpaid order for this phone in the last 24h, check for a recently paid order.
    SELECT EXISTS(
      SELECT 1 FROM jsonb_array_elements(coalesce(s->'orders','[]'::jsonb)) ord
      WHERE ord->>'status'<>'cancelado'
        AND coalesce(ord->>'paymentStatus','')<>'pago'
        AND jsonb_array_length(coalesce(ord->'payments','[]'::jsonb))=0
        AND to_timestamp((ord->>'createdAt')::bigint / 1000.0) >= now() - interval '24 hours'
        AND public.normalize_phone(coalesce(ord->>'customerPhone','')) = norm_phone
    ) INTO has_unpaid_order;

    IF NOT has_unpaid_order THEN
      SELECT ord INTO paid_order
      FROM jsonb_array_elements(coalesce(s->'orders','[]'::jsonb)) ord
      WHERE ord->>'status'<>'cancelado'
        AND (ord->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(ord->'payments','[]'::jsonb))>0)
        AND to_timestamp((ord->>'createdAt')::bigint / 1000.0) >= now() - interval '24 hours'
        AND public.normalize_phone(coalesce(ord->>'customerPhone','')) = norm_phone
      ORDER BY coalesce((ord->>'paidAt')::bigint, (ord->>'createdAt')::bigint) DESC
      LIMIT 1;

      IF paid_order IS NOT NULL THEN
        linked_order_id := paid_order->>'id';
        final_state := 'confirmed';
        reviewed_ts := now();
        _reason := 'Comanda #'||coalesce(paid_order->>'number','')||' já paga no PDV';
      END IF;
    END IF;
  END IF;

  IF duplicate THEN _reason := 'Possível reutilização de comprovante'; final_state := 'review'; reviewed_ts := NULL; END IF;
  IF final_state='review' AND enabled AND _compatible THEN final_state := 'unverified'; END IF;

  INSERT INTO public.payment_receipts(message_id,phone,request_id,order_id,storage_path,file_hash,transaction_id,evidence,state,reason,amount,reviewed_at)
  VALUES(_message,mid.phone,r.id,linked_order_id,_path,_hash,nullif(_evidence->>'transactionId',''),_evidence,final_state,_reason,total,reviewed_ts)
  RETURNING id INTO rid;

  INSERT INTO public.payment_receipt_events(receipt_id,action,reason)
  VALUES(
    rid,
    CASE
      WHEN final_state='confirmed' THEN 'Comprovante encerrado — comanda já paga no PDV'
      WHEN final_state='unverified' THEN 'Comprovante recebido — aguardando conferência'
      ELSE 'Comprovante precisa de conferência'
    END,
    _reason
  );

  UPDATE public.whatsapp_conversations SET attendance_status='needs_reply',awaiting_since=now() WHERE phone=mid.phone;
  RETURN rid;
END $function$;

-- Backfill 1: Link recent unlinked pending receipts (last 24h) to their single active unpaid request when phone differed only by 9th digit.
WITH orders AS (
  SELECT
    o->>'id' AS oid,
    o->>'status' AS status,
    (o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o->'payments','[]'::jsonb))>0) AS is_paid
  FROM public.pdv_state s, jsonb_array_elements(coalesce(s.data->'orders','[]'::jsonb)) o
  WHERE s.id=1
),
active_reqs AS (
  SELECT q.id AS req_id, q.order_id, q.quoted_total, public.normalize_phone(q.phone) AS norm_ph
  FROM public.whatsapp_order_requests q
  LEFT JOIN orders o ON o.oid=q.order_id
  WHERE q.status IN ('awaiting_acceptance','accepted')
    AND q.created_at >= now() - interval '24 hours'
    AND coalesce(o.status,'')<>'cancelado'
    AND NOT coalesce(o.is_paid,false)
),
unique_reqs AS (
  SELECT norm_ph, (array_agg(req_id))[1] AS req_id, (array_agg(order_id))[1] AS order_id, (array_agg(quoted_total))[1] AS quoted_total
  FROM active_reqs
  WHERE norm_ph IS NOT NULL
  GROUP BY norm_ph
  HAVING count(*)=1
)
UPDATE public.payment_receipts r
SET request_id=u.req_id,
    order_id=u.order_id,
    amount=CASE WHEN r.amount=0 THEN coalesce(u.quoted_total,0) ELSE r.amount END
FROM unique_reqs u
WHERE r.state IN ('review','unverified')
  AND r.request_id IS NULL
  AND r.order_id IS NULL
  AND r.received_at >= now() - interval '24 hours'
  AND public.normalize_phone(r.phone)=u.norm_ph;

-- Backfill 2: Close pending receipts whose corresponding order is already paid in PDV (without touching orders or payments).
WITH orders AS (
  SELECT
    o->>'id' AS oid,
    o->>'number' AS num,
    o->>'status' AS status,
    (o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(o->'payments','[]'::jsonb))>0) AS is_paid,
    public.normalize_phone(coalesce(o->>'customerPhone','')) AS norm_ph,
    to_timestamp((o->>'createdAt')::bigint / 1000.0) AS created_at
  FROM public.pdv_state s, jsonb_array_elements(coalesce(s.data->'orders','[]'::jsonb)) o
  WHERE s.id=1
),
paid_matches AS (
  SELECT DISTINCT ON (r.id) r.id AS rid, o.oid, o.num
  FROM public.payment_receipts r
  JOIN orders o
    ON o.is_paid AND o.status<>'cancelado'
   AND (
     (r.order_id IS NOT NULL AND o.oid=r.order_id)
     OR (
       r.order_id IS NULL
       AND o.norm_ph IS NOT NULL
       AND public.normalize_phone(r.phone)=o.norm_ph
       AND abs(extract(epoch FROM (o.created_at - r.received_at))) <= 86400
       AND NOT EXISTS (
         SELECT 1 FROM orders u
         WHERE NOT u.is_paid AND u.status<>'cancelado'
           AND u.norm_ph=o.norm_ph
           AND abs(extract(epoch FROM (u.created_at - r.received_at))) <= 86400
       )
     )
   )
  WHERE r.state IN ('review','unverified')
  ORDER BY r.id, abs(extract(epoch FROM (o.created_at - r.received_at)))
),
closed_backfill AS (
  UPDATE public.payment_receipts r
  SET state='confirmed',
      reviewed_at=now(),
      order_id=coalesce(r.order_id, pm.oid),
      reason='Pedido #'||pm.num||' já pago no PDV'
  FROM paid_matches pm
  WHERE r.id=pm.rid AND r.state IN ('review','unverified')
  RETURNING r.id, pm.num
)
INSERT INTO public.payment_receipt_events(receipt_id,action,reason,actor_name)
SELECT cb.id,'Comprovante encerrado — comanda já paga no PDV','Comanda #'||cb.num||' paga no PDV','Sistema'
FROM closed_backfill cb;