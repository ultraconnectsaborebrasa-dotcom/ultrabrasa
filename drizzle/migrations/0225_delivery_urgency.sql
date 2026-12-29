-- Additive and independent of payment, inventory, route and order status.
ALTER TABLE public.delivery_orders
  ADD COLUMN IF NOT EXISTS urgent_at timestamptz,
  ADD COLUMN IF NOT EXISTS urgent_by uuid;

-- Both board RPCs already project to_jsonb(d) and enforce role/assignment visibility.
-- Only an administrator or cashier may change the urgency of an open delivery.
CREATE OR REPLACE FUNCTION public.set_delivery_urgency(p_delivery_id uuid, p_urgent boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  actor uuid := auth.uid();
  current_status text;
BEGIN
  IF actor IS NULL OR NOT (public.has_role(actor,'admin') OR public.has_role(actor,'cashier')) THEN
    RAISE EXCEPTION 'Somente administrador ou caixa pode alterar a urgência' USING ERRCODE = '42501';
  END IF;
  IF p_urgent IS NULL THEN
    RAISE EXCEPTION 'Informe a urgência';
  END IF;
  SELECT status INTO current_status FROM public.delivery_orders WHERE id=p_delivery_id FOR UPDATE;
  IF NOT FOUND OR current_status IN ('Entregue','Cancelado') THEN
    RAISE EXCEPTION 'A entrega não está mais aberta';
  END IF;
  -- Setting the same value is idempotent and preserves the original marking.
  UPDATE public.delivery_orders
  SET urgent_at=CASE WHEN p_urgent THEN now() ELSE NULL END,
      urgent_by=CASE WHEN p_urgent THEN actor ELSE NULL END
  WHERE id=p_delivery_id AND (urgent_at IS NOT NULL) IS DISTINCT FROM p_urgent;
END;
$$;
REVOKE ALL ON FUNCTION public.set_delivery_urgency(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.set_delivery_urgency(uuid,boolean) TO authenticated;
