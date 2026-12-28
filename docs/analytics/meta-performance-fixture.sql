-- Dados sintéticos. Esperado: 102 = 3 pedidos / recebido 20; 101 = 0; SEM_ASSOCIACAO = 2 / 55.
-- Inclui deduplicação, alias de telefone, último anúncio, cancelamentos, limite temporal, pagamento não verificado e consumo de funcionário.
WITH bounds AS (SELECT '2026-01-01 00:00+00'::timestamptz AS start_at,'2026-01-08 00:00+00'::timestamptz AS end_at),
raw_messages AS (
 SELECT v.m::jsonb,v.received_at::timestamptz FROM (VALUES
 ('{"id":"m1","from":"557399000001","referral":{"source_id":"101","source_type":"ad"}}','2026-01-03 08:00+00'),
 ('{"id":"m1","from":"557399000001","referral":{"source_id":"101","source_type":"ad"}}','2026-01-03 08:05+00'),
 ('{"id":"m2","from":"557399000001","referral":{"source_id":"102","source_type":"ad"}}','2026-01-03 09:00+00')
 ) v(m,received_at)
), snapshot_orders AS (
 SELECT jsonb_build_object('id',id,'createdAt',extract(epoch from dt::timestamptz)*1000,'customerPhone',phone,'paymentStatus',pay,'status',status,'payments',jsonb_build_array(jsonb_build_object('amount',amount,'method',method,'verification',verification))) AS j
 FROM (VALUES
 ('o1','2026-01-03 10:00+00','(73) 99900-0001','pago','entregue',20,'Pix','verified'),
 ('o1','2026-01-03 10:00+00','(73) 99900-0001','pago','entregue',20,'Pix','verified'),
 ('o2','2026-01-03 10:00+00','(73) 99900-0001','pago','cancelado',20,'Pix','verified'),
 ('o3','2026-01-05 10:00+00','(73) 99900-0001','pago','entregue',25,'Pix','verified'),
 ('o4','2026-01-03 07:00+00','(73) 99900-0001','pago','entregue',30,'Pix','verified'),
 ('o5','2026-01-03 10:00+00','(73) 99900-0001','pendente','entregue',40,'Pix','verified'),
 ('o6','2026-01-03 10:00+00','(73) 99900-0001','pago','entregue',99,'Pix','unverified'),
 ('o7','2026-01-03 10:00+00','(73) 99900-0001','pago','entregue',99,'Descontar de funcionário','verified')
 ) v(id,dt,phone,pay,status,amount,method,verification)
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
    coalesce((SELECT sum((p->>'amount')::numeric) FROM jsonb_array_elements(CASE WHEN jsonb_typeof(j->'payments')='array' THEN j->'payments' ELSE '[]'::jsonb END) p WHERE jsonb_typeof(p->'amount')='number' AND p->>'verification' IS DISTINCT FROM 'unverified' AND p->>'method' IS DISTINCT FROM 'Descontar de funcionário'),0) AS revenue
  FROM snapshot_orders WHERE (j->>'paymentStatus'='pago' OR j->>'status'='pago') AND j->>'status' IS DISTINCT FROM 'cancelado'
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
), report AS (
SELECT coalesce(r.ad,s.ad) AS ad_id,coalesce(r.referrals,0) AS referrals,coalesce(r.contacts,0) AS unique_contacts,coalesce(s.paid_orders,0) AS associated_paid_orders,round(coalesce(s.paid_amount,0),2) AS associated_paid_amount
FROM referral_counts r FULL JOIN sales s USING(ad)
UNION ALL
SELECT 'SEM_ASSOCIACAO',0,0,count(*),round(coalesce(sum(p.revenue),0),2) FROM paid p WHERE NOT EXISTS(SELECT 1 FROM attributed a WHERE a.oid=p.oid)
ORDER BY associated_paid_orders DESC,ad_id
)
SELECT jsonb_build_object('start_at',(SELECT start_at FROM bounds),'end_at',(SELECT end_at FROM bounds),'rows',coalesce((SELECT jsonb_agg(to_jsonb(report) ORDER BY associated_paid_orders DESC,ad_id) FROM report),'[]'::jsonb)) AS result;

