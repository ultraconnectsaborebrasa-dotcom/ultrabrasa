-- Garante que a estrutura de descontos do entregador exista e recarrega o cache de funções.
CREATE TABLE IF NOT EXISTS public.courier_deductions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  courier_id uuid NOT NULL REFERENCES public.delivery_couriers(id) ON DELETE CASCADE,
  entry_date date NOT NULL,
  description text NOT NULL,
  amount numeric(10,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  created_by_name text,
  cancelled_at timestamptz,
  cancelled_by_name text,
  cancel_reason text,
  CONSTRAINT courier_deductions_amount_check CHECK (amount > 0 AND amount <= 100000),
  CONSTRAINT courier_deductions_description_check CHECK (length(btrim(description)) >= 3 AND length(description) <= 200)
);
CREATE INDEX IF NOT EXISTS courier_deductions_courier_date_idx ON public.courier_deductions (courier_id, entry_date);
ALTER TABLE public.courier_deductions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS courier_deductions_admin_select ON public.courier_deductions;
CREATE POLICY courier_deductions_admin_select ON public.courier_deductions FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.courier_deductions FROM authenticated;
REVOKE ALL ON public.courier_deductions FROM anon;
GRANT SELECT ON public.courier_deductions TO authenticated;
GRANT ALL ON public.courier_deductions TO service_role;

CREATE OR REPLACE FUNCTION public.read_courier_deductions(p_courier_id uuid, p_month date) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE first_day date;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Somente o administrador pode consultar os descontos'; END IF;
  IF p_courier_id IS NULL OR p_month IS NULL THEN RAISE EXCEPTION 'Selecione o entregador e o mês'; END IF;
  first_day = date_trunc('month', p_month)::date;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.entry_date DESC, d.created_at DESC) FROM public.courier_deductions d WHERE d.courier_id = p_courier_id AND d.entry_date >= first_day AND d.entry_date < (first_day + interval '1 month')::date), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.read_courier_deductions(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.read_courier_deductions(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.add_courier_deduction(p_courier_id uuid, p_date date, p_description text, p_amount numeric) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE result_id uuid; who text; clean text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Somente o administrador pode lançar descontos'; END IF;
  IF p_courier_id IS NULL OR p_date IS NULL THEN RAISE EXCEPTION 'Selecione o entregador e a data do desconto'; END IF;
  IF p_date > (now() AT TIME ZONE 'America/Sao_Paulo')::date THEN RAISE EXCEPTION 'Não é possível lançar desconto com data futura'; END IF;
  clean = btrim(coalesce(p_description, ''));
  IF length(clean) < 3 OR length(clean) > 200 THEN RAISE EXCEPTION 'Informe uma descrição com 3 a 200 caracteres'; END IF;
  IF p_amount IS NULL OR p_amount::text IN ('NaN', 'Infinity', '-Infinity') OR p_amount <= 0 OR p_amount > 100000 THEN RAISE EXCEPTION 'Informe um valor maior que zero'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.delivery_couriers c WHERE c.id = p_courier_id) THEN RAISE EXCEPTION 'Entregador não encontrado'; END IF;
  SELECT display_name INTO who FROM public.profiles WHERE id = auth.uid();
  INSERT INTO public.courier_deductions (courier_id, entry_date, description, amount, created_by, created_by_name)
  VALUES (p_courier_id, p_date, clean, round(p_amount, 2), auth.uid(), who) RETURNING id INTO result_id;
  RETURN result_id;
END $$;
REVOKE ALL ON FUNCTION public.add_courier_deduction(uuid, date, text, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_courier_deduction(uuid, date, text, numeric) TO authenticated;

CREATE OR REPLACE FUNCTION public.cancel_courier_deduction(p_id uuid, p_reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE d public.courier_deductions; who text; clean text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Somente o administrador pode remover descontos'; END IF;
  IF p_id IS NULL THEN RAISE EXCEPTION 'Desconto não encontrado'; END IF;
  clean = btrim(coalesce(p_reason, ''));
  IF length(clean) < 3 OR length(clean) > 300 THEN RAISE EXCEPTION 'Informe o motivo da remoção com 3 a 300 caracteres'; END IF;
  SELECT * INTO d FROM public.courier_deductions WHERE id = p_id FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Desconto não encontrado'; END IF;
  IF d.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'Este desconto já foi removido'; END IF;
  SELECT display_name INTO who FROM public.profiles WHERE id = auth.uid();
  UPDATE public.courier_deductions SET cancelled_at = now(), cancelled_by_name = who, cancel_reason = clean WHERE id = p_id;
  RETURN p_id;
END $$;
REVOKE ALL ON FUNCTION public.cancel_courier_deduction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_courier_deduction(uuid, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
