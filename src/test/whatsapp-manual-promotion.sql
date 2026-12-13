BEGIN;
DO $$
DECLARE p text; k text; inv text='Podemos te enviar novidades e promoções? Responda sim ou não.'; t timestamptz=now()-interval '5 minutes'; i int; accepted boolean;
BEGIN
 FOR i IN 1..5 LOOP
  p='55999'||lpad((random()*99999999)::bigint::text,8,'0'); k='manual-promotion:'||gen_random_uuid();
  IF EXISTS(SELECT 1 FROM public.whatsapp_conversations WHERE phone=p) THEN RAISE EXCEPTION 'fixture collision'; END IF;
  INSERT INTO public.whatsapp_conversations(phone,last_inbound_at) VALUES(p,now());
  IF public.wa_prepare_promotion_invitation(p,k,inv) THEN RAISE EXCEPTION 'automatic invitation must remain disabled'; END IF;
  IF NOT public.wa_prepare_manual_promotion_invitation(p,k,inv) THEN RAISE EXCEPTION 'manual invitation must prepare'; END IF;
  INSERT INTO public.whatsapp_messages(phone,direction,source,body,status,wa_message_id,reply_to,provider_at) VALUES(p,'out','pdv',inv,'accepted','test-invite-'||k,k,t);
  PERFORM public.wa_record_promotion_invitation(p,k,'test-invite-'||k);
  IF public.wa_prepare_manual_promotion_invitation(p,'manual-promotion:'||gen_random_uuid(),inv) THEN RAISE EXCEPTION 'duplicate invite must not prepare'; END IF;
  IF i=3 THEN INSERT INTO public.whatsapp_messages(phone,direction,source,body,status,wa_message_id,provider_at) VALUES(p,'out','pdv','Confirma o pedido?','accepted','test-order-'||k,t+interval '1 minute'); END IF;
  IF i=4 THEN INSERT INTO public.whatsapp_messages(phone,direction,source,body,wa_message_id,provider_at) VALUES(p,'in','customer','quero uma marmita','test-other-'||k,t+interval '1 minute'); END IF;
  INSERT INTO public.whatsapp_messages(phone,direction,source,body,wa_message_id,provider_at) VALUES(p,'in','customer',CASE WHEN i=2 THEN 'não' ELSE 'sim' END,'test-answer-'||k,CASE WHEN i=5 THEN t+interval '25 hours' ELSE t+interval '2 minutes' END);
  accepted=public.wa_record_promotion_choice(p,'test-answer-'||k);
  IF accepted IS DISTINCT FROM (i<=2) THEN RAISE EXCEPTION 'context case % failed',i; END IF;
  IF i<=2 AND NOT EXISTS(SELECT 1 FROM public.whatsapp_promotion_permissions WHERE phone=public.normalize_phone(p) AND decision=CASE WHEN i=1 THEN 'accepted' ELSE 'declined' END) THEN RAISE EXCEPTION 'decision not recorded'; END IF;
  IF i>=3 AND EXISTS(SELECT 1 FROM public.whatsapp_promotion_permissions WHERE phone=public.normalize_phone(p) AND decision IS NOT NULL) THEN RAISE EXCEPTION 'order/late answer changed consent'; END IF;
 END LOOP;
END $$;
ROLLBACK;
