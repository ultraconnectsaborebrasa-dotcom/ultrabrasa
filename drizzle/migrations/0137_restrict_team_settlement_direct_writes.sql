REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER ON public.team_settlement_entries FROM authenticated;
REVOKE ALL ON public.team_settlement_entries FROM anon;
GRANT SELECT ON public.team_settlement_entries TO authenticated;
GRANT ALL ON public.team_settlement_entries TO service_role;