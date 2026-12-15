ALTER TABLE public.whatsapp_flows ADD COLUMN keyword text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX whatsapp_flow_keyword_unique ON public.whatsapp_flows(lower(btrim(keyword))) WHERE enabled AND keyword<>'';
ALTER TABLE public.whatsapp_flow_runs ADD COLUMN automatic boolean NOT NULL DEFAULT false;
ALTER TABLE public.whatsapp_flow_runs ADD COLUMN inbound_id text;
CREATE UNIQUE INDEX flow_runs_inbound_unique ON public.whatsapp_flow_runs(inbound_id) WHERE inbound_id IS NOT NULL;