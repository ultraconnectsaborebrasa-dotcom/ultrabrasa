-- Central de impressão opcional: nenhum pedido antigo é enviado na instalação.
CREATE TABLE public.pdv_print_station (
 id integer PRIMARY KEY CHECK(id=1), enabled boolean NOT NULL DEFAULT false,
 terminal_token uuid, label text, heartbeat_at timestamptz, paired_by uuid
);
INSERT INTO public.pdv_print_station(id) VALUES(1);
ALTER TABLE public.pdv_print_station ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pdv_print_station FROM PUBLIC,anon,authenticated;

CREATE TABLE public.pdv_print_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id text NOT NULL, order_number text NOT NULL,
 target text NOT NULL CHECK(target IN ('kitchen','cashier','delivery')),
 event_key text NOT NULL, automatic boolean NOT NULL, requested_by uuid,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','claimed','submitted','needs_review','cancelled')),
 lease_id uuid, lease_until timestamptz, attempts integer NOT NULL DEFAULT 0,
 last_error text, UNIQUE(order_id,event_key)
);
ALTER TABLE public.pdv_print_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pdv_print_jobs FROM PUBLIC,anon,authenticated;
CREATE INDEX pdv_print_jobs_pending_idx ON public.pdv_print_jobs(created_at,id) WHERE state='pending';
CREATE INDEX pdv_print_jobs_claimed_idx ON public.pdv_print_jobs(lease_until) WHERE state='claimed';
CREATE INDEX pdv_print_jobs_recent_idx ON public.pdv_print_jobs(created_at DESC,id DESC);
CREATE INDEX pdv_print_jobs_auto_pending_order_idx ON public.pdv_print_jobs(order_id,target) WHERE automatic AND state='pending';

-- Exactly one automatic event for a new kitchen submission, new direct paid sale
-- or additional items on a kitchen order; changes in payment / ready / delivery
-- stages alone never duplicate a kitchen receipt.
CREATE OR REPLACE FUNCTION public.pdv_queue_automatic_print()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE station_enabled boolean; item record; destination text;
BEGIN
 IF NEW.id<>1 OR NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
 SELECT enabled INTO station_enabled FROM public.pdv_print_station WHERE id=1;
 IF NOT station_enabled THEN RETURN NEW; END IF;
 -- Serialize paired-device operations and queue claims with job creation.
 SELECT enabled INTO station_enabled FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 IF NOT station_enabled THEN RETURN NEW; END IF;
 FOR item IN
  SELECT n.o AS current_order, prev.o AS previous_order
  FROM jsonb_array_elements(coalesce(NEW.data->'orders','[]'::jsonb)) n(o)
  LEFT JOIN jsonb_array_elements(coalesce(OLD.data->'orders','[]'::jsonb)) prev(o) ON prev.o->>'id'=n.o->>'id'
  WHERE n.o->>'id' IS NOT NULL
    AND coalesce(n.o->>'courierSale','false')<>'true'
    AND (
      (n.o->>'status' IN ('cozinha','pronto')
       AND (prev.o IS NULL OR coalesce(prev.o->>'status','') NOT IN ('cozinha','pronto') OR n.o->'items' IS DISTINCT FROM prev.o->'items'))
      OR (n.o->>'status' IN ('pago','retirado') AND (prev.o IS NULL OR prev.o->>'status'='aberta')
          AND (n.o->>'paymentStatus'='pago' OR n.o->>'status'='pago'))
    )
 LOOP
  destination:=CASE WHEN item.current_order->>'status' IN ('cozinha','pronto') THEN 'kitchen' ELSE 'cashier' END;
  -- Multiple updates before the terminal sees the order share a single pending copy.
  UPDATE public.pdv_print_jobs SET order_number=coalesce(item.current_order->>'number',''),updated_at=now()
   WHERE order_id=item.current_order->>'id' AND target=destination AND state='pending' AND automatic;
  IF NOT FOUND THEN
   INSERT INTO public.pdv_print_jobs(order_id,order_number,target,event_key,automatic,requested_by)
   VALUES(item.current_order->>'id',coalesce(item.current_order->>'number',''),destination,
    'auto:'||NEW.revision::text||':'||destination,true,auth.uid())
   ON CONFLICT(order_id,event_key) DO NOTHING;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.pdv_queue_automatic_print() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER pdv_queue_automatic_print AFTER UPDATE OF data ON public.pdv_state
 FOR EACH ROW EXECUTE FUNCTION public.pdv_queue_automatic_print();

-- One designated device; admin pairing never replaces an in-flight print.
CREATE FUNCTION public.pdv_pair_print_station(_token uuid,_label text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') OR _token IS NULL THEN RAISE EXCEPTION 'Apenas o administrador pode cadastrar a central'; END IF;
 PERFORM 1 FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 UPDATE public.pdv_print_jobs SET state='needs_review',updated_at=now(),last_error='A central não confirmou o envio; conferir o papel antes de reimprimir'
 WHERE state='claimed' AND lease_until<=now();
 IF EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE state='claimed') THEN RAISE EXCEPTION 'Aguarde a impressão atual antes de trocar a central'; END IF;
 UPDATE public.pdv_print_station SET enabled=true,terminal_token=_token,label=left(coalesce(nullif(trim(_label),''),'Notebook principal'),60),
  heartbeat_at=NULL,paired_by=auth.uid() WHERE id=1;
END $$;

CREATE FUNCTION public.pdv_disable_print_station()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM 1 FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 IF EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE state IN ('pending','claimed','needs_review')) THEN
  RAISE EXCEPTION 'Resolva ou arquive as impressões pendentes antes de desativar a central';
 END IF;
 UPDATE public.pdv_print_station SET enabled=false,terminal_token=NULL,heartbeat_at=NULL WHERE id=1;
END $$;

-- The caller never sends amounts, items, HTML, QR or a raw printer payload.
-- Automatic jobs come only from the snapshot trigger, even when a stale client
-- requests auto-print. Manual clicks use a unique request id.
CREATE FUNCTION public.pdv_route_print(_order_id text,_target text,_automatic boolean,_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE enabled_value boolean; snapshot jsonb; o jsonb; staff boolean:=public.wa_staff(); operator_role boolean:=public.has_role(auth.uid(),'operator');
BEGIN
 IF NOT coalesce(staff OR operator_role,false) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT enabled INTO enabled_value FROM public.pdv_print_station WHERE id=1;
 IF NOT enabled_value THEN RETURN jsonb_build_object('mode','local'); END IF;
 IF _automatic IS TRUE THEN RETURN jsonb_build_object('mode','central'); END IF;
 IF _target NOT IN ('kitchen','cashier','delivery') OR _target IS NULL OR _request IS NULL OR nullif(_order_id,'') IS NULL THEN RAISE EXCEPTION 'Solicitação inválida'; END IF;
 SELECT enabled INTO enabled_value FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 IF NOT enabled_value THEN RETURN jsonb_build_object('mode','local'); END IF;
 SELECT data INTO snapshot FROM public.pdv_state WHERE id=1;
 SELECT el INTO o FROM jsonb_array_elements(coalesce(snapshot->'orders','[]'::jsonb)) el WHERE el->>'id'=_order_id LIMIT 1;
 IF o IS NULL THEN RAISE EXCEPTION 'Comanda ainda não encontrada; aguarde sincronizar'; END IF;
 IF NOT staff AND (_target<>'kitchen' OR o->>'status' NOT IN ('aberta','cozinha','pronto')) THEN RAISE EXCEPTION 'Sem permissão para imprimir esta comanda'; END IF;
 IF o->>'status'='cancelado' THEN RAISE EXCEPTION 'Pedido cancelado; não será enviado à central'; END IF;
 IF _target='delivery' AND o->>'type'<>'Delivery' THEN RAISE EXCEPTION 'Comanda não é entrega'; END IF;
 -- A double click or second device cannot add another copy while the same
 -- receipt target is already waiting or being sent.
 IF EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE order_id=_order_id AND target=_target AND state IN ('pending','claimed')) THEN
  RETURN jsonb_build_object('mode','central');
 END IF;
 INSERT INTO public.pdv_print_jobs(order_id,order_number,target,event_key,automatic,requested_by)
 VALUES(_order_id,coalesce(o->>'number',''),_target,'manual:'||_request::text,false,auth.uid())
 ON CONFLICT(order_id,event_key) DO NOTHING;
 RETURN jsonb_build_object('mode','central');
END $$;

CREATE FUNCTION public.pdv_print_station_status()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE station public.pdv_print_station; result jsonb;
BEGIN
 IF NOT coalesce(public.wa_staff() OR public.has_role(auth.uid(),'operator'),false) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT * INTO station FROM public.pdv_print_station WHERE id=1;
 SELECT jsonb_build_object('enabled',station.enabled,'label',station.label,
  'online',coalesce(station.enabled AND station.heartbeat_at>now()-interval '35 seconds',false),
  'canManage',public.has_role(auth.uid(),'admin'),
  'pending',(SELECT count(*) FROM public.pdv_print_jobs WHERE state='pending'),
  'review',(SELECT count(*) FROM public.pdv_print_jobs WHERE state='needs_review' OR (state='claimed' AND lease_until<=now())),
  'jobs',CASE WHEN public.wa_staff() THEN (SELECT coalesce(jsonb_agg(row_to_json(recent)),'[]'::jsonb) FROM (
    SELECT id,order_number,target,automatic,attempts,
     CASE WHEN state='claimed' AND lease_until<=now() THEN 'needs_review' ELSE state END AS state,
     created_at,updated_at,last_error
    FROM public.pdv_print_jobs
    ORDER BY (state IN ('pending','claimed','needs_review')) DESC,created_at DESC,id DESC LIMIT 25
  ) recent) ELSE '[]'::jsonb END) INTO result;
 RETURN result;
END $$;

-- Only the paired authenticated terminal may claim the next job. A crashed
-- terminal's expired claim is ambiguous: do not blindly reprint it.
CREATE FUNCTION public.pdv_claim_print(_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE station public.pdv_print_station; job public.pdv_print_jobs; snapshot jsonb; o jsonb; lease uuid; printable jsonb;
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT * INTO station FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 IF NOT station.enabled OR station.terminal_token IS DISTINCT FROM _token OR _token IS NULL THEN RETURN jsonb_build_object('active',false); END IF;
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
 RETURN jsonb_build_object('active',true,'job',jsonb_build_object('id',job.id,'lease',lease,'target',job.target,'order',printable,
  'pct',coalesce(snapshot->'settings'->'serviceFeePct','0'::jsonb)));
END $$;

CREATE FUNCTION public.pdv_finish_print(_token uuid,_job uuid,_lease uuid,_outcome text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF _outcome IS NULL OR _outcome NOT IN ('submitted','needs_review') THEN RAISE EXCEPTION 'Resultado inválido'; END IF;
 PERFORM 1 FROM public.pdv_print_station WHERE id=1 AND enabled AND terminal_token=_token FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Central não autorizada'; END IF;
 UPDATE public.pdv_print_jobs SET state=_outcome,updated_at=now(),lease_id=NULL,lease_until=NULL,
  last_error=CASE WHEN _outcome='needs_review' THEN 'Envio não confirmado. Confira o cupom e a conexão antes de reimprimir.' ELSE NULL END
  WHERE id=_job AND state='claimed' AND lease_id=_lease;
 IF NOT FOUND THEN RAISE EXCEPTION 'Reserva de impressão não encontrada'; END IF;
END $$;

CREATE FUNCTION public.pdv_resolve_print(_job uuid,_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.wa_staff() THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 PERFORM 1 FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 IF _action='retry' THEN
  UPDATE public.pdv_print_jobs SET state='pending',lease_id=NULL,lease_until=NULL,updated_at=now()
  WHERE id=_job AND (state='needs_review' OR (state='claimed' AND lease_until<=now()));
 ELSIF _action='dismiss' THEN
  UPDATE public.pdv_print_jobs SET state='cancelled',lease_id=NULL,lease_until=NULL,updated_at=now(),last_error='Encerrado pela equipe, sem nova impressão'
  WHERE id=_job AND (state IN ('pending','needs_review') OR (state='claimed' AND lease_until<=now()));
 ELSE RAISE EXCEPTION 'Ação inválida'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'Trabalho indisponível para esta ação'; END IF;
END $$;

REVOKE ALL ON FUNCTION public.pdv_pair_print_station(uuid,text),public.pdv_disable_print_station(),public.pdv_route_print(text,text,boolean,uuid),
 public.pdv_print_station_status(),public.pdv_claim_print(uuid),public.pdv_finish_print(uuid,uuid,uuid,text),public.pdv_resolve_print(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pdv_pair_print_station(uuid,text),public.pdv_disable_print_station(),public.pdv_route_print(text,text,boolean,uuid),
 public.pdv_print_station_status(),public.pdv_claim_print(uuid),public.pdv_finish_print(uuid,uuid,uuid,text),public.pdv_resolve_print(uuid,text) TO authenticated;
