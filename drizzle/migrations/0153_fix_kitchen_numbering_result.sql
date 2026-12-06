CREATE OR REPLACE FUNCTION public.assign_kitchen_order_numbers()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE active_shift public.kitchen_shifts; new_id text; seq integer; previous_orders jsonb='[]'; result jsonb;
BEGIN
 IF TG_OP='UPDATE' THEN
  IF NEW.data->'orders' IS NOT DISTINCT FROM OLD.data->'orders' THEN RETURN NEW; END IF;
  previous_orders=coalesce(OLD.data->'orders','[]');
 END IF;
 IF jsonb_typeof(NEW.data->'orders') IS DISTINCT FROM 'array' THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.data->'orders') e WHERE nullif(e.value->>'id','') IS NULL) THEN
  RAISE EXCEPTION 'Pedido sem identificação';
 END IF;
 FOR new_id IN
  SELECT e.value->>'id' FROM jsonb_array_elements(NEW.data->'orders') WITH ORDINALITY e(value,ord)
  WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(previous_orders) p WHERE p.value->>'id'=e.value->>'id')
    AND NOT EXISTS (SELECT 1 FROM public.kitchen_order_numbers k WHERE k.order_id=e.value->>'id')
  ORDER BY e.ord
 LOOP
  SELECT * INTO active_shift FROM public.kitchen_shifts WHERE closed_at IS NULL FOR UPDATE;
  IF active_shift.id IS NULL THEN
   INSERT INTO public.kitchen_shifts(code,opened_by) VALUES(CASE WHEN (clock_timestamp() AT TIME ZONE 'America/Bahia')::time < time '16:00' THEN 'morning' ELSE 'night' END,auth.uid()) RETURNING * INTO active_shift;
  END IF;
  UPDATE public.kitchen_shifts SET last_number=last_number+1 WHERE id=active_shift.id RETURNING last_number INTO seq;
  INSERT INTO public.kitchen_order_numbers(order_id,shift_id,sequence_number) VALUES(new_id,active_shift.id,seq);
 END LOOP;
 WITH prev AS (SELECT p.value->>'id' id, p.value pv FROM jsonb_array_elements(previous_orders) p)
 SELECT coalesce(jsonb_agg(
   CASE WHEN k.order_id IS NOT NULL THEN e.value||jsonb_build_object('kitchen',jsonb_build_object('shiftId',k.shift_id,'shift',s.code,'number',k.sequence_number,'openedAt',floor(extract(epoch FROM s.opened_at)*1000)))
        WHEN prev.pv ? 'kitchen' THEN (e.value-'kitchen')||jsonb_build_object('kitchen',prev.pv->'kitchen')
        ELSE e.value-'kitchen' END ORDER BY e.ord),'[]'::jsonb)
 INTO result
 FROM jsonb_array_elements(NEW.data->'orders') WITH ORDINALITY e(value,ord)
 LEFT JOIN public.kitchen_order_numbers k ON k.order_id=e.value->>'id'
 LEFT JOIN public.kitchen_shifts s ON s.id=k.shift_id
 LEFT JOIN (SELECT DISTINCT ON (id) id,pv FROM prev) prev ON prev.id=e.value->>'id';
 NEW.data=jsonb_set(NEW.data,'{orders}',result);
 RETURN NEW;
END $function$;