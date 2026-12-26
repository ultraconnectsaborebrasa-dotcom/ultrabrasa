-- Keep the existing private token and scanner. Only expand eligibility for a
-- delivery containing marmita and a real customer instruction before 16h.
CREATE FUNCTION public.delivery_qr_has_observation(p_note text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT EXISTS(
  SELECT 1 FROM regexp_split_to_table(coalesce(p_note,''), E'[·|]|[\\r\\n]+') AS parts(part)
  CROSS JOIN LATERAL (SELECT regexp_replace(part,'^[[:space:]]+|[[:space:]]+$','','g') AS note) AS cleaned
  WHERE note <> ''
   AND note !~* '^(Origem:[[:space:]]*)?BOT AUTOM[ÁA]TICO[.!]?$'
   AND note !~* '^Pagamento( na entrega)?[[:space:]]*(\([^)]*\))?[[:space:]]*:'
   AND note !~* '^Levar (a )?maquininha([[:space:]]+de[[:space:]]+cart[ãa]o)?[.!]?$'
   AND note !~* '^Marmita do Dia[[:space:]]*[—–-][[:space:]]*card[áa]pio p[úu]blico[[:space:]]*[—–-][[:space:]]*pedido[[:space:]]+C[0-9]+$'
 );
$$;
CREATE FUNCTION public.delivery_qr_special_marmita(p_order jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT coalesce(p_order->>'type'='Delivery',false)
 AND EXISTS (SELECT 1 FROM jsonb_array_elements(coalesce(p_order->'items','[]'::jsonb)) i
             WHERE i->>'name' ~* 'marmita' AND (i->>'qty')::numeric>0)
 AND (public.delivery_qr_has_observation(p_order->>'note') OR EXISTS(
   SELECT 1 FROM jsonb_array_elements(coalesce(p_order->'items','[]'::jsonb)) i
   WHERE (i->>'qty')::numeric>0 AND public.delivery_qr_has_observation(i->>'note')));
$$;
REVOKE ALL ON FUNCTION public.delivery_qr_has_observation(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.delivery_qr_special_marmita(jsonb) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.issue_night_delivery_qr(p_order_id text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.delivery_orders; target uuid; code uuid; o jsonb;
BEGIN
 SELECT * INTO d FROM public.delivery_orders WHERE order_id=p_order_id;
 IF d.id IS NULL THEN RAISE EXCEPTION 'Entrega não encontrada'; END IF;
 SELECT courier_id INTO target FROM public.delivery_routes WHERE id=d.route_id;
 IF NOT public.delivery_staff() AND NOT (public.has_role(auth.uid(),'courier') AND EXISTS(SELECT 1 FROM public.delivery_couriers WHERE user_id=auth.uid() AND active AND deleted_at IS NULL AND id=coalesce(target,d.assigned_courier_id))) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF (d.created_at AT TIME ZONE 'America/Bahia')::date <> (now() AT TIME ZONE 'America/Bahia')::date OR d.status IN ('Entregue','Cancelado') THEN RETURN NULL; END IF;
 IF (d.created_at AT TIME ZONE 'America/Bahia')::time < time '16:00' THEN
  SELECT value INTO o FROM public.pdv_state s CROSS JOIN LATERAL jsonb_array_elements(s.data->'orders') WHERE s.id=1 AND value->>'id'=d.order_id;
  IF NOT public.delivery_qr_special_marmita(o) THEN RETURN NULL; END IF;
 END IF;
 INSERT INTO public.delivery_qr_codes(order_id) VALUES(p_order_id) ON CONFLICT(order_id) DO NOTHING;
 SELECT token INTO code FROM public.delivery_qr_codes WHERE order_id=p_order_id;
 RETURN 'UBDEL1:'||code::text;
END $$;
REVOKE ALL ON FUNCTION public.issue_night_delivery_qr(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.issue_night_delivery_qr(text) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.claim_night_delivery_qr(p_token uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c public.delivery_couriers; d public.delivery_orders; target uuid; rid uuid; snapshot jsonb; o jsonb; result_number integer;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'courier') THEN RAISE EXCEPTION 'Entre com a conta de entregador para ler a comanda'; END IF;
 PERFORM pg_advisory_xact_lock(742021);
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1 FOR UPDATE;
 SELECT * INTO c FROM public.delivery_couriers WHERE user_id=auth.uid() AND active AND deleted_at IS NULL FOR UPDATE;
 IF c.id IS NULL OR NOT public.courier_has_open_shift(c.id) OR c.operational_status<>'available' THEN RAISE EXCEPTION 'Bata o ponto de entrada e fique disponível antes de ler a comanda'; END IF;
 SELECT dd.* INTO d FROM public.delivery_orders dd JOIN public.delivery_qr_codes q ON q.order_id=dd.order_id WHERE q.token=p_token FOR UPDATE OF dd;
 IF d.id IS NULL THEN RAISE EXCEPTION 'QR code inválido'; END IF;
 IF (d.created_at AT TIME ZONE 'America/Bahia')::date <> (now() AT TIME ZONE 'America/Bahia')::date THEN RAISE EXCEPTION 'Este código não é de uma entrega da noite de hoje ou de uma marmita especial de hoje'; END IF;
 IF d.status IN ('Entregue','Cancelado') THEN RAISE EXCEPTION 'Entrega já encerrada'; END IF;
 SELECT courier_id INTO target FROM public.delivery_routes WHERE id=d.route_id FOR UPDATE;
 target=coalesce(target,d.assigned_courier_id);
 IF target IS NOT NULL AND target<>c.id THEN RAISE EXCEPTION 'Esta entrega já está designada para outro motoboy'; END IF;
 SELECT value INTO o FROM jsonb_array_elements(snapshot->'orders') WHERE value->>'id'=d.order_id;
 IF o IS NULL OR o->>'type'<>'Delivery' OR o->>'status' NOT IN ('aberta','cozinha','pronto','entrega') THEN RAISE EXCEPTION 'Comanda indisponível para retirada'; END IF;
 IF (d.created_at AT TIME ZONE 'America/Bahia')::time < time '16:00' AND NOT public.delivery_qr_special_marmita(o) THEN RAISE EXCEPTION 'Este código não é de uma marmita com observação'; END IF;
 result_number=(o->>'number')::integer;
 IF target=c.id AND d.route_id IS NOT NULL THEN
  IF o->>'status' IN ('aberta','cozinha') AND d.status IN ('Aguardando preparo','Pronto para entrega') THEN
   UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=d.order_id THEN value||jsonb_build_object('status','pronto') ELSE value END) FROM jsonb_array_elements(snapshot->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
   UPDATE public.delivery_orders SET status='Pronto para entrega' WHERE id=d.id;
   RETURN jsonb_build_object('number',result_number,'alreadyAssigned',false);
  END IF;
  RETURN jsonb_build_object('number',result_number,'alreadyAssigned',true);
 END IF;
 IF d.status NOT IN ('Aguardando preparo','Pronto para entrega') THEN RAISE EXCEPTION 'Entrega indisponível'; END IF;
 IF d.route_id IS NOT NULL THEN RAISE EXCEPTION 'Peça à loja para liberar a rota antes de ler este código'; END IF;
 PERFORM public.validate_delivery_input(jsonb_build_object('address',d.address));
 PERFORM public.assert_courier_marmita_stock(c.id,ARRAY[d.id],NULL);
 UPDATE public.pdv_state SET data=jsonb_set(snapshot,'{orders}',(SELECT jsonb_agg(CASE WHEN value->>'id'=d.order_id THEN value||jsonb_build_object('status','pronto') ELSE value END) FROM jsonb_array_elements(snapshot->'orders'))),revision=revision+1,updated_at=now() WHERE id=1;
 SELECT r.id INTO rid FROM public.delivery_routes r WHERE r.courier_id=c.id AND EXISTS(SELECT 1 FROM public.delivery_orders x WHERE x.route_id=r.id AND x.status='Pronto para entrega') AND NOT EXISTS(SELECT 1 FROM public.delivery_orders x WHERE x.route_id=r.id AND x.status='Em rota') ORDER BY r.created_at DESC LIMIT 1 FOR UPDATE;
 IF rid IS NULL THEN rid=gen_random_uuid(); INSERT INTO public.delivery_routes(id,name,courier_id,origin,created_by) VALUES(rid,'Entregas · '||left(c.name,80),c.id,coalesce(snapshot->'business'->>'address',''),auth.uid()); END IF;
 UPDATE public.delivery_orders SET status='Pronto para entrega',route_id=rid,assigned_courier_id=c.id,position=(SELECT coalesce(max(position),0)+1 FROM public.delivery_orders WHERE route_id=rid) WHERE id=d.id;
 RETURN jsonb_build_object('number',result_number,'alreadyAssigned',false);
END $$;
REVOKE ALL ON FUNCTION public.claim_night_delivery_qr(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.claim_night_delivery_qr(uuid) TO authenticated,service_role;
