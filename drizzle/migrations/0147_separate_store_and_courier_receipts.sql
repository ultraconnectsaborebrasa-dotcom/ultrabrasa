CREATE OR REPLACE FUNCTION public.courier_receipt_category(p_payment jsonb, p_paid_at bigint, p_departed_at timestamptz, p_saved_category text DEFAULT NULL)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
 SELECT CASE
 WHEN p_payment->>'verification'='unverified' THEN 'unverified'
 WHEN nullif(p_payment->>'courierId','') IS NOT NULL AND p_payment->>'method'='Dinheiro' THEN 'cash'
 WHEN nullif(p_payment->>'courierId','') IS NOT NULL AND p_payment->>'method' IN ('Crédito','Débito','Cartão','Vale-refeição','Pix') THEN 'card'
 WHEN nullif(p_payment->>'courierId','') IS NULL AND (p_saved_category='prepaid' OR (p_departed_at IS NOT NULL AND to_timestamp(p_paid_at::numeric/1000)<=p_departed_at)) THEN 'prepaid'
 ELSE 'store' END
$$;
REVOKE ALL ON FUNCTION public.courier_receipt_category(jsonb,bigint,timestamptz,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.courier_receipt_category(jsonb,bigint,timestamptz,text) TO service_role;
DO $patch$
DECLARE old_def text; new_def text;
BEGIN
 SELECT pg_get_functiondef('public.read_courier_settlement(date)'::regprocedure) INTO old_def;
 new_def=regexp_replace(old_def, 'CASE WHEN p->>''verification''=''unverified'' THEN ''unverified''.*?END category,', 'public.courier_receipt_category(p,(d.o->>''paidAt'')::bigint,d.departed_at,link->>''category'') category,', 's');
 IF new_def=old_def THEN RAISE EXCEPTION 'Settlement classification block not found'; END IF;
 EXECUTE new_def;
 SELECT pg_get_functiondef('public.guard_shift_exit_deliveries()'::regprocedure) INTO old_def;
 new_def=regexp_replace(old_def, '''category'',CASE.*?END\)\)', '''category'',public.courier_receipt_category(p,(o->>''paidAt'')::bigint,d.departed_at,NULL)))', 's');
 IF new_def=old_def THEN RAISE EXCEPTION 'Shift classification block not found'; END IF;
 EXECUTE new_def;
END $patch$;