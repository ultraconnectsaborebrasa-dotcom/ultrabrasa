ALTER TABLE public.delivery_orders ADD COLUMN receipt_answer text, ADD COLUMN receipt_answered_at timestamptz, ADD COLUMN receipt_answered_by uuid;
ALTER TABLE public.delivery_orders ADD CONSTRAINT delivery_receipt_answer_valid CHECK (receipt_answer IS NULL OR receipt_answer IN ('payment_recorded','customer_paid','not_received'));
CREATE FUNCTION public.guard_courier_delivery_receipt() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.status='Entregue' AND OLD.status IS DISTINCT FROM NEW.status AND NOT public.delivery_staff() AND public.has_role(auth.uid(),'courier') THEN
  IF NEW.receipt_answer IS NULL OR NEW.receipt_answered_by IS DISTINCT FROM auth.uid() OR NEW.receipt_answered_at IS DISTINCT FROM transaction_timestamp() THEN RAISE EXCEPTION 'Responda sobre o recebimento antes de finalizar a entrega'; END IF;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_courier_delivery_receipt() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER guard_courier_delivery_receipt BEFORE UPDATE OF status ON public.delivery_orders FOR EACH ROW EXECUTE FUNCTION public.guard_courier_delivery_receipt();
CREATE FUNCTION public.complete_courier_delivery(p_delivery_id uuid,p_receipt_answer text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.delivery_orders; o jsonb; total numeric; paid numeric;
BEGIN
 IF NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Somente o entregador pode responder'; END IF;
 IF p_receipt_answer IS NULL OR p_receipt_answer NOT IN ('payment_recorded','customer_paid','not_received') THEN RAISE EXCEPTION 'Responda sobre o recebimento antes de finalizar a entrega'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 SELECT * INTO d FROM public.delivery_orders WHERE id=p_delivery_id FOR UPDATE;
 IF d.id IS NULL OR NOT EXISTS(SELECT 1 FROM public.delivery_routes r JOIN public.delivery_couriers c ON c.id=r.courier_id WHERE r.id=d.route_id AND c.user_id=auth.uid() AND c.active) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF d.status NOT IN ('Pronto para entrega','Em rota') THEN RAISE EXCEPTION 'Entrega não disponível para finalização'; END IF;
 SELECT v INTO o FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') v WHERE s.id=1 AND v->>'id'=d.order_id FOR UPDATE OF s;
 IF o IS NULL THEN RAISE EXCEPTION 'Pedido não encontrado. Atualize a tela'; END IF;
 total=greatest(0,coalesce((SELECT sum((i->>'qty')::numeric*(i->>'price')::numeric) FROM jsonb_array_elements(coalesce(o->'items','[]')) i),0)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0));
 paid=coalesce((SELECT sum((p->>'amount')::numeric) FROM jsonb_array_elements(coalesce(o->'payments','[]')) p),0);
 IF p_receipt_answer='payment_recorded' AND total>paid THEN RAISE EXCEPTION 'Registre o recebimento antes de selecionar pagamento registrado'; END IF;
 IF p_receipt_answer IN ('not_received','customer_paid') AND total<=paid THEN RAISE EXCEPTION 'O pagamento já está registrado. Atualize e confira a resposta'; END IF;
 IF p_receipt_answer='customer_paid' AND (d.customer_paid_reported_at IS NULL OR d.customer_paid_rejected_at>=d.customer_paid_reported_at) THEN RAISE EXCEPTION 'Avise a loja que o cliente informou pagamento antes de finalizar'; END IF;
 UPDATE public.delivery_orders SET receipt_answer=p_receipt_answer,receipt_answered_at=transaction_timestamp(),receipt_answered_by=auth.uid() WHERE id=d.id;
 PERFORM public.update_delivery_status(d.id,'Entregue');
END $$;
REVOKE ALL ON FUNCTION public.complete_courier_delivery(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.complete_courier_delivery(uuid,text) TO authenticated,service_role;