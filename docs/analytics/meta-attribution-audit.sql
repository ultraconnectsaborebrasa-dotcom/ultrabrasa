-- Relatório somente leitura. Executar em ambiente administrativo autorizado.
-- Janela padrão: últimos sete dias completos, no horário de Eunápolis.
-- Referência de anúncio + telefone normalizado pela função oficial do PDV + pedido criado em até 24h.
-- Associação observacional, não conversão oficial Meta. Não envia dados à Meta.
WITH bounds AS (
  SELECT (date_trunc('day', now() AT TIME ZONE 'America/Bahia') - interval '7 days') AT TIME ZONE 'America/Bahia' AS start_at,
         date_trunc('day', now() AT TIME ZONE 'America/Bahia') AT TIME ZONE 'America/Bahia' AS end_at
), raw_webhook AS (
  SELECT w.payload,w.received_at FROM public.whatsapp_webhook_events w CROSS JOIN bounds b
  WHERE w.event='whatsapp.message' AND w.received_at >= b.start_at-interval '24 hours' AND w.received_at < b.end_at
), snapshot_orders AS (
  SELECT j FROM public.pdv_state CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(data->'orders')='array' THEN data->'orders' ELSE '[]'::jsonb END) j
), raw_messages AS (
  SELECT m, w.received_at FROM raw_webhook w
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(w.payload->'entry')='array' THEN w.payload->'entry' ELSE '[]'::jsonb END) e
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(e->'changes')='array' THEN e->'changes' ELSE '[]'::jsonb END) c
  CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(c->'value'->'messages')='array' THEN c->'value'->'messages' ELSE '[]'::jsonb END) m
  WHERE m->'referral'->>'source_type'='ad' AND m->'referral'->>'source_id' ~ '^[0-9]{1,30}$'
    AND NULLIF(m->>'id','') IS NOT NULL
), normalized_refs AS (
  SELECT m->>'id' AS mid,m->'referral'->>'source_id' AS ad,received_at AS ts,
    CASE WHEN m->>'from' ~ '^[0-9]+$' THEN m->>'from' END AS digits
  FROM raw_messages
), refs AS (
  SELECT DISTINCT ON(mid) mid,ad,ts,public.normalize_phone(digits) AS phone
  FROM normalized_refs WHERE public.normalize_phone(digits) IS NOT NULL ORDER BY mid,ts,ad
), normalized_orders AS (
  SELECT j->>'id' AS oid, to_timestamp((j->>'createdAt')::numeric/1000) AS dt,
    CASE WHEN j->>'customerPhone' ~ '^[+0-9 ()-]+$' THEN regexp_replace(j->>'customerPhone','[^0-9]','','g') END AS digits,
    coalesce((SELECT sum((p->>'amount')::numeric) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(j->'payments')='array' THEN j->'payments' ELSE '[]'::jsonb END) p WHERE jsonb_typeof(p->'amount')='number'),0) AS revenue
  FROM snapshot_orders WHERE j->>'paymentStatus'='pago' AND j->>'status'<>'cancelado'
    AND NULLIF(j->>'id','') IS NOT NULL AND jsonb_typeof(j->'createdAt')='number'
), paid AS (
  SELECT DISTINCT ON(oid) oid,dt,revenue,
    public.normalize_phone(digits) AS phone
  FROM normalized_orders CROSS JOIN bounds b WHERE dt>=b.start_at AND dt<b.end_at ORDER BY oid,dt DESC
), attributed AS (
  SELECT p.oid,p.revenue, r.ad FROM paid p JOIN LATERAL (
    SELECT ad FROM refs WHERE phone=p.phone AND ts<=p.dt AND ts>=p.dt-interval '24 hours' ORDER BY ts DESC,mid LIMIT 1
  ) r ON true
), referral_counts AS (
  SELECT ad,count(*) AS referrals,count(DISTINCT phone) AS contacts FROM refs CROSS JOIN bounds b WHERE ts>=b.start_at AND ts<b.end_at GROUP BY ad
), sales AS (
  SELECT ad,count(*) AS paid_orders,sum(revenue) AS paid_amount FROM attributed GROUP BY ad
)
SELECT coalesce(r.ad,s.ad) AS ad_id,coalesce(r.referrals,0) AS referrals,coalesce(r.contacts,0) AS unique_contacts,coalesce(s.paid_orders,0) AS associated_paid_orders,round(coalesce(s.paid_amount,0),2) AS associated_paid_amount
FROM referral_counts r FULL JOIN sales s USING(ad)
UNION ALL
SELECT 'SEM_ASSOCIACAO',0,0,count(*),round(coalesce(sum(p.revenue),0),2) FROM paid p WHERE NOT EXISTS(SELECT 1 FROM attributed a WHERE a.oid=p.oid)
ORDER BY associated_paid_orders DESC,ad_id;
