CREATE TABLE public.team_settlement_entries (
 id uuid PRIMARY KEY,
 courier_id uuid REFERENCES public.delivery_couriers(id) ON DELETE CASCADE,
 profile_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,
 person_name text NOT NULL,
 entry_date date NOT NULL,
 kind text NOT NULL CHECK(kind IN ('consumption','debt','credit')),
 description text NOT NULL CHECK(length(btrim(description)) BETWEEN 3 AND 300),
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 settled_amount numeric(12,2) NOT NULL DEFAULT 0 CHECK(settled_amount>=0 AND settled_amount<=amount),
 cancelled boolean NOT NULL DEFAULT false,
 audit jsonb NOT NULL DEFAULT '[]'::jsonb,
 created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((courier_id IS NOT NULL)::integer+(profile_id IS NOT NULL)::integer=1)
);
GRANT SELECT ON public.team_settlement_entries TO authenticated;
GRANT ALL ON public.team_settlement_entries TO service_role;
ALTER TABLE public.team_settlement_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Administrators read team settlement" ON public.team_settlement_entries FOR SELECT TO authenticated USING((SELECT public.has_role((SELECT auth.uid()),'admin')));
CREATE INDEX team_settlement_courier_date_idx ON public.team_settlement_entries(courier_id,entry_date DESC);
CREATE INDEX team_settlement_profile_date_idx ON public.team_settlement_entries(profile_id,entry_date DESC);
CREATE INDEX team_settlement_date_idx ON public.team_settlement_entries(entry_date DESC,id);

CREATE OR REPLACE FUNCTION public.add_team_settlement_entry(p_id uuid,p_person text,p_date date,p_kind text,p_description text,p_amount numeric)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE cid uuid; pid uuid; pname text; existing public.team_settlement_entries; actor_name text;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador pode registrar acertos da equipe'; END IF;
 IF p_id IS NULL OR p_date IS NULL OR p_kind IS NULL OR p_kind NOT IN ('consumption','debt','credit') OR length(btrim(coalesce(p_description,''))) NOT BETWEEN 3 AND 300 OR p_amount IS NULL OR p_amount::text IN ('NaN','Infinity','-Infinity') OR round(p_amount,2)<=0 OR p_amount>9999999999 THEN RAISE EXCEPTION 'Informe data, descrição e valor válidos'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,744001));
 SELECT * INTO existing FROM public.team_settlement_entries WHERE id=p_id;
 IF existing.id IS NOT NULL THEN
  IF (CASE WHEN existing.courier_id IS NOT NULL THEN 'courier:'||existing.courier_id ELSE 'staff:'||existing.profile_id END) IS DISTINCT FROM p_person OR existing.entry_date IS DISTINCT FROM p_date OR existing.kind IS DISTINCT FROM p_kind OR existing.description IS DISTINCT FROM btrim(p_description) OR existing.amount IS DISTINCT FROM round(p_amount,2) THEN RAISE EXCEPTION 'Este lançamento já foi registrado com outros dados'; END IF;
  RETURN p_id;
 END IF;
 IF p_person LIKE 'courier:%' THEN
  cid=substring(p_person FROM 9)::uuid;
  SELECT name INTO pname FROM public.delivery_couriers WHERE id=cid AND deleted_at IS NULL;
 ELSIF p_person LIKE 'staff:%' THEN
  pid=substring(p_person FROM 7)::uuid;
  SELECT display_name INTO pname FROM public.profiles WHERE id=pid;
 ELSE RAISE EXCEPTION 'Pessoa inválida'; END IF;
 IF pname IS NULL THEN RAISE EXCEPTION 'Pessoa não encontrada'; END IF;
 SELECT display_name INTO actor_name FROM public.profiles WHERE id=auth.uid();
 INSERT INTO public.team_settlement_entries(id,courier_id,profile_id,person_name,entry_date,kind,description,amount,created_by,audit)
 VALUES(p_id,cid,pid,pname,p_date,p_kind,btrim(p_description),round(p_amount,2),auth.uid(),jsonb_build_array(jsonb_build_object('action','created','at',now(),'actor',auth.uid(),'actor_name',actor_name,'amount',round(p_amount,2))));
 RETURN p_id;
END $fn$;
REVOKE ALL ON FUNCTION public.add_team_settlement_entry(uuid,text,date,text,text,numeric) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.add_team_settlement_entry(uuid,text,date,text,text,numeric) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.update_team_settlement_entry(p_id uuid,p_settled numeric,p_cancel boolean DEFAULT false,p_reason text DEFAULT '')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE entry public.team_settlement_entries; actor_name text;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador pode conferir acertos da equipe'; END IF;
 SELECT * INTO entry FROM public.team_settlement_entries WHERE id=p_id FOR UPDATE;
 IF entry.id IS NULL OR entry.cancelled THEN RAISE EXCEPTION 'Lançamento indisponível'; END IF;
 IF p_cancel IS NULL OR p_settled IS NULL OR p_settled::text IN ('NaN','Infinity','-Infinity') OR p_settled<0 OR round(p_settled,2)>entry.amount THEN RAISE EXCEPTION 'Valor quitado deve estar entre zero e o valor do lançamento'; END IF;
 IF p_cancel AND (entry.settled_amount>0 OR length(btrim(coalesce(p_reason,'')))<3) THEN RAISE EXCEPTION 'Para cancelar, desfaça a quitação e informe o motivo'; END IF;
 IF (p_cancel OR round(p_settled,2)<entry.settled_amount) AND length(btrim(coalesce(p_reason,'')))<3 THEN RAISE EXCEPTION 'Informe o motivo da correção'; END IF;
 IF NOT p_cancel AND entry.settled_amount=round(p_settled,2) THEN RETURN; END IF;
 SELECT display_name INTO actor_name FROM public.profiles WHERE id=auth.uid();
 UPDATE public.team_settlement_entries SET settled_amount=round(p_settled,2),cancelled=p_cancel,updated_at=now(),audit=audit||jsonb_build_array(jsonb_build_object('action',CASE WHEN p_cancel THEN 'cancelled' ELSE 'settled' END,'at',now(),'actor',auth.uid(),'actor_name',actor_name,'previous_settled',entry.settled_amount,'settled',round(p_settled,2),'reason',btrim(coalesce(p_reason,'')))) WHERE id=p_id;
END $fn$;
REVOKE ALL ON FUNCTION public.update_team_settlement_entry(uuid,numeric,boolean,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_team_settlement_entry(uuid,numeric,boolean,text) TO authenticated,service_role;

CREATE OR REPLACE FUNCTION public.read_team_settlement(p_from date,p_to date,p_person text DEFAULT '',p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $fn$
DECLARE people jsonb; rows jsonb; totals jsonb; total_count integer;
BEGIN
 IF NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Somente o administrador pode consultar acertos da equipe'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_to<p_from OR p_to-p_from>366 OR p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Escolha um período de até 366 dias'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name),'[]') INTO people FROM (
  SELECT 'courier:'||id AS key,name,'Motoboy'::text AS label FROM public.delivery_couriers WHERE deleted_at IS NULL
  UNION ALL SELECT 'staff:'||p.id,p.display_name,CASE WHEN EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='cashier') THEN 'Caixa' ELSE 'Funcionário' END FROM public.profiles p WHERE NOT EXISTS(SELECT 1 FROM public.delivery_couriers c WHERE c.user_id=p.id AND c.deleted_at IS NULL) AND NOT EXISTS(SELECT 1 FROM public.user_roles r WHERE r.user_id=p.id AND r.role='admin')
 ) x;
 WITH entries AS (
  SELECT e.id::text AS id,'entry' AS source,CASE WHEN e.courier_id IS NOT NULL THEN 'courier:'||e.courier_id ELSE 'staff:'||e.profile_id END AS person_key,e.person_name,e.entry_date,e.kind,e.description,e.amount,e.settled_amount,e.amount-e.settled_amount AS pending,e.cancelled,false AS open_shift,e.audit
  FROM public.team_settlement_entries e WHERE e.entry_date BETWEEN p_from AND p_to
  UNION ALL SELECT t.id::text,'shift','courier:'||t.courier_id,c.name,t.shift_date,'shift',CASE WHEN t.shift_code='morning' THEN 'Turno da manhã' ELSE 'Turno da noite' END,t.amount,t.paid_amount,CASE WHEN t.exit_at IS NULL THEN 0 ELSE greatest(0,t.amount-t.paid_amount) END,false,t.exit_at IS NULL,'[]'::jsonb
  FROM public.courier_time_entries t JOIN public.delivery_couriers c ON c.id=t.courier_id WHERE t.shift_date BETWEEN p_from AND p_to
 ), filtered AS (SELECT * FROM entries WHERE coalesce(p_person,'')='' OR person_key=p_person)
 SELECT coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY page.entry_date DESC,page.person_name,page.id) FROM (SELECT * FROM filtered ORDER BY entry_date DESC,person_name,id LIMIT 100 OFFSET p_offset) page),'[]'),
 jsonb_build_object('owed',coalesce(sum(pending) FILTER(WHERE NOT cancelled AND kind IN ('credit','shift')),0),'receivable',coalesce(sum(pending) FILTER(WHERE NOT cancelled AND kind IN ('consumption','debt')),0),'paid',coalesce(sum(settled_amount) FILTER(WHERE NOT cancelled AND kind IN ('credit','shift')),0),'received',coalesce(sum(settled_amount) FILTER(WHERE NOT cancelled AND kind IN ('consumption','debt')),0)),count(*) INTO rows,totals,total_count FROM filtered;
 RETURN jsonb_build_object('people',people,'rows',rows,'totals',totals,'count',total_count);
END $fn$;
REVOKE ALL ON FUNCTION public.read_team_settlement(date,date,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_team_settlement(date,date,text,integer) TO authenticated,service_role;