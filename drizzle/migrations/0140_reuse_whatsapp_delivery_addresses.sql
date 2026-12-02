CREATE OR REPLACE FUNCTION public.lookup_delivery_addresses(phone_query text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE digits text;
BEGIN
IF NOT public.delivery_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
digits=public.normalize_phone(phone_query);
IF digits IS NULL THEN RETURN '[]'::jsonb; END IF;
RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id',a.id,'address',a.address,'name',c.name,'phone',c.phone) ORDER BY a.updated_at DESC,a.created_at DESC,a.id) FROM public.delivery_addresses a JOIN public.pdv_customers c ON c.id=a.customer_id WHERE c.phone=digits OR public.normalize_phone(c.phone)=digits),'[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.lookup_delivery_addresses(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.lookup_delivery_addresses(text) TO authenticated,service_role;