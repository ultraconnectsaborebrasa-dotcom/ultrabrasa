-- Read-only assertions for the authoritative lunch QR eligibility.
DO $test$
BEGIN
 IF NOT public.delivery_qr_special_marmita('{"type":"Delivery","note":"Sem feijão","items":[{"name":"Marmita completa","qty":1}]}'::jsonb) THEN
  RAISE EXCEPTION 'Customer instruction did not qualify';
 END IF;
 IF NOT public.delivery_qr_special_marmita('{"type":"Delivery","items":[{"name":"Marmita","qty":1,"note":"Sem salada"}]}'::jsonb) THEN
  RAISE EXCEPTION 'Item instruction did not qualify';
 END IF;
 IF public.delivery_qr_special_marmita('{"type":"Delivery","note":"Marmita do Dia — cardápio público — pedido C1715 · Origem: BOT AUTOMÁTICO · Pagamento: Pix · Levar a maquininha de cartão","items":[{"name":"Marmita","qty":1}]}'::jsonb) THEN
  RAISE EXCEPTION 'Automatic metadata qualified';
 END IF;
 IF public.delivery_qr_special_marmita('{"type":"Delivery","note":"Sem cebola","items":[{"name":"Lanche","qty":1}]}'::jsonb) THEN
  RAISE EXCEPTION 'Non-marmita qualified';
 END IF;
 IF NOT public.delivery_qr_special_marmita('{"type":"Delivery","items":[{"name":"Marmita","qty":1},{"name":"Guaraná 350 ml","qty":1}]}'::jsonb) THEN
  RAISE EXCEPTION 'Marmita with soda did not qualify';
 END IF;
 IF public.delivery_qr_special_marmita('{"type":"Delivery","items":[{"name":"Marmita","qty":1},{"name":"Água","qty":1}]}'::jsonb) OR
    public.delivery_qr_special_marmita('{"type":"Delivery","items":[{"name":"Coca-Cola","qty":1}]}'::jsonb) THEN
  RAISE EXCEPTION 'Water or soda alone qualified';
 END IF;
 IF public.delivery_qr_special_marmita('{"type":"Retirada","note":"Sem feijão","items":[{"name":"Marmita","qty":1}]}'::jsonb) THEN
  RAISE EXCEPTION 'Pickup qualified';
 END IF;
END $test$;
