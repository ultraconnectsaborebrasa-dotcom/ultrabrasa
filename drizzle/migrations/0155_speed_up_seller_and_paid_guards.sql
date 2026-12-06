CREATE OR REPLACE FUNCTION public.validate_pdv_sellers()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$ BEGIN
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin') THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(OLD.data->'orders','[]')) p(v)
   LEFT JOIN jsonb_array_elements(coalesce(NEW.data->'orders','[]')) n(v) ON n.v->>'id'=p.v->>'id'
   WHERE n.v IS NULL OR n.v->'sellerId' IS DISTINCT FROM p.v->'sellerId' OR n.v->'sellerName' IS DISTINCT FROM p.v->'sellerName') THEN
  RAISE EXCEPTION 'O atendente da venda não pode ser alterado';
 END IF;
 RETURN NEW; END $function$;

CREATE OR REPLACE FUNCTION public.guard_customer_paid_review()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF public.has_role(auth.uid(),'courier') AND EXISTS(
  SELECT 1 FROM jsonb_array_elements(NEW.data->'orders') n(o)
  JOIN jsonb_array_elements(OLD.data->'orders') prev(o) ON prev.o->>'id'=n.o->>'id'
  JOIN public.delivery_orders d ON d.order_id=n.o->>'id'
  WHERE n.o IS DISTINCT FROM prev.o AND d.customer_paid_reported_at IS NOT NULL AND (d.customer_paid_rejected_at IS NULL OR d.customer_paid_reported_at>d.customer_paid_rejected_at) AND coalesce(prev.o->>'paymentStatus','')<>'pago' AND (n.o->>'paymentStatus'='pago' OR jsonb_array_length(coalesce(n.o->'payments','[]'))>jsonb_array_length(coalesce(prev.o->'payments','[]')))) THEN
  RAISE EXCEPTION 'Cliente informou pagamento: Caixa ou Administrador precisa conferir';
 END IF;
 RETURN NEW;
END $function$;