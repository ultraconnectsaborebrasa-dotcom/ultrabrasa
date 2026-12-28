-- Do not cancel a fresh inbound response before the worker can replace it
-- with the current closure notice. Never resurrect existing cancelled jobs.
DO $migration$
DECLARE d text;
  old_block text := $old$    WHERE state = 'pending'
      AND kind <> 'interpret'
      AND coalesce(payload->>'automatic', 'false') = 'true';$old$;
  new_block text := $new$    WHERE state = 'pending'
      AND kind NOT IN ('interpret','receipt')
      AND coalesce(payload->>'automatic', 'false') = 'true'
      AND dedup_key NOT LIKE 'stock-exhausted:%'
      AND NOT (
        kind = 'text'
        AND nullif(payload->>'inboundId','') IS NOT NULL
        AND created_at >= now() - interval '5 minutes'
        AND dedup_key NOT LIKE '%reminder:%'
        AND dedup_key NOT LIKE 'service-return:%'
        AND dedup_key NOT LIKE 'attachment-ack:%'
      );
    -- Mark only the fresh jobs we preserved, so reopening before their lease
    -- cannot release an outdated sales response.
    UPDATE public.whatsapp_jobs
    SET payload = jsonb_set(payload, '{closureInterrupted}', 'true'::jsonb, true)
    WHERE state = 'pending'
      AND kind = 'text'
      AND coalesce(payload->>'automatic','false') = 'true'
      AND nullif(payload->>'inboundId','') IS NOT NULL
      AND created_at >= now() - interval '5 minutes'
      AND dedup_key NOT LIKE 'stock-exhausted:%'
      AND dedup_key NOT LIKE 'store-location:%'
      AND dedup_key NOT LIKE 'store-location-pin:%'
      AND dedup_key NOT LIKE '%reminder:%'
      AND dedup_key NOT LIKE 'service-return:%'
      AND dedup_key NOT LIKE 'attachment-ack:%';$new$;
BEGIN
  d := pg_get_functiondef('public.set_whatsapp_stock_exhausted(boolean)'::regprocedure);
  IF position(old_block IN d)=0 THEN
    RAISE EXCEPTION 'Definição de encerramento de estoque mudou; revisar antes de aplicar';
  END IF;
  EXECUTE replace(d,old_block,new_block);
END $migration$;
