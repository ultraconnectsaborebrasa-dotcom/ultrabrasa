CREATE TABLE public.whatsapp_flows (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, enabled boolean NOT NULL DEFAULT false, steps jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE,DELETE ON public.whatsapp_flows TO authenticated; GRANT ALL ON public.whatsapp_flows TO service_role;
ALTER TABLE public.whatsapp_flows ENABLE ROW LEVEL SECURITY;
CREATE POLICY flows_read ON public.whatsapp_flows FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY flows_insert ON public.whatsapp_flows FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY flows_update ON public.whatsapp_flows FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY flows_delete ON public.whatsapp_flows FOR DELETE TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE TABLE public.whatsapp_flow_runs (id uuid PRIMARY KEY, flow_id uuid NOT NULL REFERENCES public.whatsapp_flows(id), phone text NOT NULL REFERENCES public.whatsapp_conversations(phone), steps jsonb NOT NULL, step_index integer NOT NULL DEFAULT 0, state text NOT NULL DEFAULT 'pending', due_at timestamptz NOT NULL, started_by uuid NOT NULL, error text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX flow_runs_flow_idx ON public.whatsapp_flow_runs(flow_id); CREATE INDEX flow_runs_phone_idx ON public.whatsapp_flow_runs(phone); CREATE INDEX flow_runs_due_idx ON public.whatsapp_flow_runs(state,due_at); CREATE UNIQUE INDEX flow_runs_one_active ON public.whatsapp_flow_runs(phone) WHERE state IN ('pending','sending');
GRANT SELECT ON public.whatsapp_flow_runs TO authenticated; GRANT ALL ON public.whatsapp_flow_runs TO service_role;
ALTER TABLE public.whatsapp_flow_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY flow_runs_read ON public.whatsapp_flow_runs FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));
CREATE FUNCTION public.wa_claim_flow_run() RETURNS SETOF public.whatsapp_flow_runs LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
UPDATE whatsapp_flow_runs SET state='unknown',error='Envio interrompido: conferir conversa antes de reenviar',updated_at=now() WHERE state='sending' AND updated_at < now()-interval '5 minutes';
RETURN QUERY UPDATE whatsapp_flow_runs SET state='sending',updated_at=now() WHERE id=(SELECT id FROM whatsapp_flow_runs WHERE state='pending' AND due_at<=now() ORDER BY due_at,id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *;
END $$;
REVOKE ALL ON FUNCTION public.wa_claim_flow_run() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.wa_claim_flow_run() TO service_role;