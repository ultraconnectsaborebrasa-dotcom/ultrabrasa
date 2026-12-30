-- The administrator-paired native station token is a 122-bit random capability
-- (crypto.randomUUID). It authorizes ONLY its own print queue, never a PDV session.
-- Existing native pairings continue to work; browser pairings still require staff.
-- Keep one shared locked queue implementation for the old and new entry points.
CREATE FUNCTION public.pdv_claim_print_internal(_token uuid,_native_only boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE station public.pdv_print_station; job public.pdv_print_jobs; snapshot jsonb; o jsonb; lease uuid; printable jsonb; d public.delivery_orders; delivery_payload jsonb; qr_code uuid; total_value numeric;
BEGIN
 SELECT * INTO station FROM public.pdv_print_station WHERE id=1
  AND (NOT _native_only OR (enabled AND terminal_token=_token AND label='Ultrabrasa Print · Epson TM-T20')) FOR UPDATE;
 IF NOT FOUND OR NOT station.enabled OR station.terminal_token IS DISTINCT FROM _token OR _token IS NULL OR (_native_only AND station.label IS DISTINCT FROM 'Ultrabrasa Print · Epson TM-T20') THEN RETURN jsonb_build_object('active',false); END IF;
 IF station.heartbeat_at IS NULL OR station.heartbeat_at<now()-interval '12 seconds' THEN
  UPDATE public.pdv_print_station SET heartbeat_at=now() WHERE id=1;
 END IF;
 UPDATE public.pdv_print_jobs SET state='needs_review',updated_at=now(),
  last_error='A central não confirmou o envio; conferir o papel antes de reimprimir'
  WHERE state='claimed' AND lease_until<=now();
 IF EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE state='claimed') THEN RETURN jsonb_build_object('active',true); END IF;
 SELECT * INTO job FROM public.pdv_print_jobs WHERE state='pending' ORDER BY created_at,id LIMIT 1 FOR UPDATE;
 IF job.id IS NULL THEN RETURN jsonb_build_object('active',true); END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 SELECT el INTO o FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) el WHERE el->>'id'=job.order_id LIMIT 1;
 IF o IS NULL OR o->>'status'='cancelado' THEN
  UPDATE public.pdv_print_jobs SET state='cancelled',updated_at=now(),last_error='Comanda removida ou cancelada antes do envio' WHERE id=job.id;
  RETURN jsonb_build_object('active',true);
 END IF;
 lease:=gen_random_uuid();
 UPDATE public.pdv_print_jobs SET state='claimed',lease_id=lease,lease_until=now()+interval '3 minutes',attempts=attempts+1,updated_at=now() WHERE id=job.id;
 -- Receipt-only allowlist, no entire commercial state / fiscal or stock data.
 printable:=jsonb_build_object('id',o->'id','number',o->'number','kitchen',o->'kitchen','type',o->'type','tableNumber',o->'tableNumber',
  'customer',coalesce(o->'customer','""'::jsonb),'customerPhone',o->'customerPhone','delivery',o->'delivery','note',coalesce(o->'note','""'::jsonb),
  'createdAt',o->'createdAt','status',o->'status','paymentStatus',o->'paymentStatus','paidAt',o->'paidAt',
  'discount',coalesce(o->'discount','0'::jsonb),'fee',coalesce(o->'fee','0'::jsonb),'serviceFee',coalesce(o->'serviceFee','false'::jsonb),'serviceAmount',o->'serviceAmount',
  'items',coalesce((SELECT jsonb_agg(jsonb_build_object('uid',i->'uid','productId',i->'productId','name',i->'name','qty',i->'qty','price',i->'price','note',i->'note')) FROM jsonb_array_elements(coalesce(o->'items','[]'::jsonb)) i),'[]'::jsonb),
  'payments',coalesce((SELECT jsonb_agg(jsonb_build_object('method',p->'method','amount',p->'amount','verification',p->'verification')) FROM jsonb_array_elements(coalesce(o->'payments','[]'::jsonb)) p),'[]'::jsonb));
 -- The native capability gets only this leased order's delivery details and QR.
 -- No permission to read the delivery board or issue arbitrary QR codes.
 IF _native_only AND o->>'type'='Delivery' THEN
  SELECT * INTO d FROM public.delivery_orders WHERE order_id=job.order_id;
  IF d.id IS NOT NULL THEN
   total_value:=greatest(0,coalesce((SELECT sum((i->>'qty')::numeric*(i->>'price')::numeric) FROM jsonb_array_elements(coalesce(o->'items','[]'::jsonb)) i),0)-coalesce((o->>'discount')::numeric,0)+coalesce((o->>'fee')::numeric,0)+coalesce((o->>'serviceAmount')::numeric,0));
   delivery_payload:=jsonb_build_object('id',d.id,'order_id',d.order_id,'number',o->'number','kitchen',o->'kitchen',
    'customer',d.customer,'phone',d.phone,'address',d.address,'created_at',d.created_at,'note',coalesce(o->>'note',''),
    'items',coalesce((SELECT jsonb_agg(jsonb_build_object('productId',i->'productId','name',i->'name','qty',i->'qty','note',i->'note')) FROM jsonb_array_elements(coalesce(o->'items','[]'::jsonb)) i),'[]'::jsonb),
    'payment_method',d.payment_method,'total',total_value,
    'due',greatest(0,total_value-coalesce((SELECT sum((p->>'amount')::numeric) FROM jsonb_array_elements(coalesce(o->'payments','[]'::jsonb)) p),0)),
    'change',greatest(0,d.cash_for-total_value));
   -- Same eligibility as issue_night_delivery_qr. Merely issues the existing
   -- delivery token; no status change, dispatch, assignment or payment.
   IF (d.created_at AT TIME ZONE 'America/Bahia')::date=(now() AT TIME ZONE 'America/Bahia')::date
    AND d.status NOT IN ('Entregue','Cancelado')
    AND ((d.created_at AT TIME ZONE 'America/Bahia')::time>=time '16:00' OR public.delivery_qr_special_marmita(o)) THEN
     INSERT INTO public.delivery_qr_codes(order_id) VALUES(job.order_id) ON CONFLICT(order_id) DO NOTHING;
     SELECT token INTO qr_code FROM public.delivery_qr_codes WHERE order_id=job.order_id;
   END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('active',true,'job',jsonb_build_object('id',job.id,'lease',lease,'target',job.target,'order',printable,
  'pct',coalesce(snapshot->'settings'->'serviceFeePct','0'::jsonb)) ||
  CASE WHEN _native_only THEN jsonb_build_object('deviceReceipt',jsonb_build_object('delivery',delivery_payload,'qrCode',CASE WHEN qr_code IS NOT NULL THEN 'UBDEL1:'||qr_code::text END)) ELSE '{}'::jsonb END);
END $$;

CREATE FUNCTION public.pdv_finish_print_internal(_token uuid,_job uuid,_lease uuid,_outcome text,_native_only boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF _outcome IS NULL OR _outcome NOT IN ('submitted','needs_review') THEN RAISE EXCEPTION 'Resultado inválido'; END IF;
 PERFORM 1 FROM public.pdv_print_station WHERE id=1 AND enabled AND terminal_token=_token AND (NOT _native_only OR label='Ultrabrasa Print · Epson TM-T20') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Central não autorizada'; END IF;
 UPDATE public.pdv_print_jobs SET state=_outcome,updated_at=now(),lease_id=NULL,lease_until=NULL,
  last_error=CASE WHEN _outcome='needs_review' THEN 'Envio não confirmado. Confira o cupom e a conexão antes de reimprimir.' ELSE NULL END
  WHERE id=_job AND state='claimed' AND lease_id=_lease;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de impressão não encontrada'; END IF;
END $$;

CREATE FUNCTION public.pdv_ping_print_station_internal(_token uuid,_native_only boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE station public.pdv_print_station;
BEGIN
 SELECT * INTO station FROM public.pdv_print_station WHERE id=1
  AND (NOT _native_only OR (enabled AND terminal_token=_token AND label='Ultrabrasa Print · Epson TM-T20')) FOR UPDATE;
 IF NOT FOUND OR NOT station.enabled OR _token IS NULL OR station.terminal_token IS DISTINCT FROM _token OR (_native_only AND station.label IS DISTINCT FROM 'Ultrabrasa Print · Epson TM-T20') THEN RETURN false; END IF;
 IF station.heartbeat_at IS NULL OR station.heartbeat_at<now()-interval '12 seconds' THEN
  UPDATE public.pdv_print_station SET heartbeat_at=now() WHERE id=1;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.pdv_claim_print_internal(uuid,boolean),
 public.pdv_finish_print_internal(uuid,uuid,uuid,text,boolean),
 public.pdv_ping_print_station_internal(uuid,boolean) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.pdv_claim_print(_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.wa_staff(),false) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 RETURN public.pdv_claim_print_internal(_token,false);
END $$;
CREATE OR REPLACE FUNCTION public.pdv_finish_print(_token uuid,_job uuid,_lease uuid,_outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.wa_staff(),false) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM public.pdv_finish_print_internal(_token,_job,_lease,_outcome,false);
END $$;
CREATE OR REPLACE FUNCTION public.pdv_ping_print_station(_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT coalesce(public.wa_staff(),false) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 RETURN public.pdv_ping_print_station_internal(_token,false);
END $$;

CREATE FUNCTION public.pdv_device_claim_print(_token uuid)
RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.pdv_claim_print_internal(_token,true)
$$;
CREATE FUNCTION public.pdv_device_finish_print(_token uuid,_job uuid,_lease uuid,_outcome text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.pdv_finish_print_internal(_token,_job,_lease,_outcome,true)
$$;
CREATE FUNCTION public.pdv_device_ping_print_station(_token uuid)
RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 SELECT public.pdv_ping_print_station_internal(_token,true)
$$;
-- A device may inspect only whether it is paired and aggregate queue counts.
CREATE FUNCTION public.pdv_device_print_status(_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF _token IS NULL OR NOT EXISTS(SELECT 1 FROM public.pdv_print_station WHERE id=1 AND enabled AND terminal_token=_token AND label='Ultrabrasa Print · Epson TM-T20') THEN
  RETURN jsonb_build_object('active',false);
 END IF;
 RETURN jsonb_build_object('active',true,
  'pending',(SELECT count(*) FROM public.pdv_print_jobs WHERE state='pending'),
  'review',(SELECT count(*) FROM public.pdv_print_jobs WHERE state='needs_review' OR (state='claimed' AND lease_until<=now())));
END $$;
REVOKE ALL ON FUNCTION public.pdv_device_claim_print(uuid),public.pdv_device_finish_print(uuid,uuid,uuid,text),
 public.pdv_device_ping_print_station(uuid),public.pdv_device_print_status(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pdv_device_claim_print(uuid),public.pdv_device_finish_print(uuid,uuid,uuid,text),
 public.pdv_device_ping_print_station(uuid),public.pdv_device_print_status(uuid) TO anon,authenticated;
