CREATE OR REPLACE FUNCTION public.lease_external_delivery_outbox(p_limit integer)
 RETURNS TABLE(order_id text, version bigint)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 RETURN QUERY
 WITH candidates AS (
  SELECT o.order_id AS cid FROM public.external_delivery_outbox o
  WHERE o.available_at<=now() AND (o.state IN ('pending','failed') OR o.state='sending' AND o.leased_at<now()-interval '2 minutes')
  ORDER BY o.created_at LIMIT greatest(1,least(p_limit,10)) FOR UPDATE SKIP LOCKED
 ), leased AS (
  UPDATE public.external_delivery_outbox o SET state='sending',attempts=o.attempts+1,leased_at=now(),updated_at=now()
  WHERE o.order_id IN (SELECT c.cid FROM candidates c) RETURNING o.order_id AS oid,o.version AS ver
 ) SELECT l.oid, l.ver FROM leased l;
END $function$;