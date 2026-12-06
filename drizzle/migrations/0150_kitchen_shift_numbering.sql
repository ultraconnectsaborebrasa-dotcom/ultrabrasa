CREATE TABLE public.kitchen_shifts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 code text NOT NULL CHECK (code IN ('morning','night')),
 opened_at timestamptz NOT NULL DEFAULT now(),
 closed_at timestamptz,
 opened_by uuid,
 last_number integer NOT NULL DEFAULT 0 CHECK (last_number >= 0)
);
GRANT SELECT ON public.kitchen_shifts TO authenticated;
GRANT ALL ON public.kitchen_shifts TO service_role;
ALTER TABLE public.kitchen_shifts ENABLE ROW LEVEL SECURITY;
CREATE POLICY kitchen_shifts_staff_read ON public.kitchen_shifts FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')) OR (select public.has_role((select auth.uid()),'cashier')) OR (select public.has_role((select auth.uid()),'operator')));
CREATE UNIQUE INDEX kitchen_shifts_one_open ON public.kitchen_shifts ((true)) WHERE closed_at IS NULL;
CREATE INDEX kitchen_shifts_history ON public.kitchen_shifts (opened_at DESC);

CREATE TABLE public.kitchen_order_numbers (
 order_id text PRIMARY KEY,
 shift_id uuid NOT NULL REFERENCES public.kitchen_shifts(id),
 sequence_number integer NOT NULL CHECK(sequence_number > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(shift_id,sequence_number)
);
GRANT ALL ON public.kitchen_order_numbers TO service_role;
ALTER TABLE public.kitchen_order_numbers ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.kitchen_order_numbers IS 'Immutable operational identity; legacy orders are not backfilled. No commercial or fiscal numbering changes.';

CREATE FUNCTION public.open_kitchen_shift(p_code text, p_expected uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE current_shift public.kitchen_shifts; fresh public.kitchen_shifts;
BEGIN
 IF NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier')) THEN RAISE EXCEPTION 'Sem permissão para abrir turno'; END IF;
 IF p_code IS NULL OR p_code NOT IN ('morning','night') THEN RAISE EXCEPTION 'Turno inválido'; END IF;
 PERFORM pg_advisory_xact_lock(742019);
 SELECT * INTO current_shift FROM public.kitchen_shifts WHERE closed_at IS NULL FOR UPDATE;
 IF current_shift.id IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'O turno mudou em outro terminal. Atualize antes de abrir outro.'; END IF;
 IF current_shift.id IS NOT NULL THEN UPDATE public.kitchen_shifts SET closed_at=clock_timestamp() WHERE id=current_shift.id; END IF;
 INSERT INTO public.kitchen_shifts(code,opened_by) VALUES(p_code,auth.uid()) RETURNING * INTO fresh;
 RETURN to_jsonb(fresh);
END $$;
REVOKE ALL ON FUNCTION public.open_kitchen_shift(text,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_kitchen_shift(text,uuid) TO authenticated,service_role;

CREATE FUNCTION public.assign_kitchen_order_numbers() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE active_shift public.kitchen_shifts; entry jsonb; prior jsonb; assigned public.kitchen_order_numbers; result jsonb='[]'; seq integer; previous_orders jsonb='[]';
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
  previous_orders=coalesce(OLD.data->'orders','[]');
 END IF;
 IF jsonb_typeof(NEW.data->'orders') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
 FOR entry IN SELECT value FROM jsonb_array_elements(NEW.data->'orders') LOOP
  SELECT * INTO assigned FROM public.kitchen_order_numbers WHERE order_id=entry->>'id';
  IF assigned.order_id IS NULL THEN
   SELECT value INTO prior FROM jsonb_array_elements(previous_orders) WHERE value->>'id'=entry->>'id';
   IF prior IS NOT NULL THEN
    -- Existing legacy orders keep their exact original operational fields (normally absent).
    entry=entry-'kitchen';
    IF prior ? 'kitchen' THEN entry=entry||jsonb_build_object('kitchen',prior->'kitchen'); END IF;
   ELSE
    IF nullif(entry->>'id','') IS NULL THEN RAISE EXCEPTION 'Pedido sem identificação'; END IF;
    SELECT * INTO active_shift FROM public.kitchen_shifts WHERE closed_at IS NULL FOR UPDATE;
    IF active_shift.id IS NULL THEN
     INSERT INTO public.kitchen_shifts(code,opened_by) VALUES(CASE WHEN (clock_timestamp() AT TIME ZONE 'America/Bahia')::time < time '16:00' THEN 'morning' ELSE 'night' END,auth.uid()) RETURNING * INTO active_shift;
    END IF;
    UPDATE public.kitchen_shifts SET last_number=last_number+1 WHERE id=active_shift.id RETURNING last_number INTO seq;
    INSERT INTO public.kitchen_order_numbers(order_id,shift_id,sequence_number) VALUES(entry->>'id',active_shift.id,seq) RETURNING * INTO assigned;
   END IF;
  END IF;
  IF assigned.order_id IS NOT NULL THEN
   SELECT * INTO active_shift FROM public.kitchen_shifts WHERE id=assigned.shift_id;
   entry=entry||jsonb_build_object('kitchen',jsonb_build_object('shiftId',assigned.shift_id,'shift',active_shift.code,'number',assigned.sequence_number,'openedAt',floor(extract(epoch FROM active_shift.opened_at)*1000)));
  END IF;
  result=result||jsonb_build_array(entry);
 END LOOP;
 NEW.data=jsonb_set(NEW.data,'{orders}',result);
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.assign_kitchen_order_numbers() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ab_assign_kitchen_order_numbers BEFORE INSERT OR UPDATE ON public.pdv_state FOR EACH ROW EXECUTE FUNCTION public.assign_kitchen_order_numbers();

-- Extend only operational allowlisted fields; retain every original permission and commercial projection.
DO $$ DECLARE fname text; definition text;
BEGIN
 FOREACH fname IN ARRAY ARRAY['read_pdv_cashier','read_pdv_operator','read_delivery_board'] LOOP
  SELECT pg_get_functiondef(p.oid) INTO definition FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname=fname AND p.pronargs=0;
  IF definition IS NULL OR position('''number'',o->''number''' in definition)=0 THEN RAISE EXCEPTION 'Projeção não encontrada: %',fname; END IF;
  definition=replace(definition,'''number'',o->''number''','''number'',o->''number'',''kitchen'',o->''kitchen''');
  EXECUTE definition;
 END LOOP;
END $$;