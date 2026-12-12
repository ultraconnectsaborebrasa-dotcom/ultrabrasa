DO $$
DECLARE definition text; before_text text; after_text text;
BEGIN
 definition=pg_get_functiondef('public.complete_courier_delivery(uuid,text)'::regprocedure);
 before_text=$old$IF p_receipt_answer='customer_paid' AND (d.customer_paid_reported_at IS NULL OR d.customer_paid_rejected_at>=d.customer_paid_reported_at) THEN RAISE EXCEPTION 'Avise a loja que o cliente informou pagamento antes de finalizar'; END IF;$old$;
 after_text=$new$IF p_receipt_answer='customer_paid' THEN PERFORM public.report_delivery_customer_paid(d.order_id); END IF;$new$;
 IF strpos(definition,before_text)=0 THEN RAISE EXCEPTION 'Função de finalização diferente da versão esperada'; END IF;
 EXECUTE replace(definition,before_text,after_text);
END $$;