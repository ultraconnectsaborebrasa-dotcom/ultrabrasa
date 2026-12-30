-- Only the paired, authorized station may announce availability; no job claim or resend.
CREATE OR REPLACE FUNCTION public.pdv_ping_print_station(_token uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE station public.pdv_print_station;
BEGIN
 IF NOT coalesce(public.wa_staff(),false) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 SELECT * INTO station FROM public.pdv_print_station WHERE id=1 FOR UPDATE;
 IF NOT FOUND OR NOT station.enabled OR _token IS NULL OR station.terminal_token IS DISTINCT FROM _token THEN RETURN false; END IF;
 IF station.heartbeat_at IS NULL OR station.heartbeat_at<now()-interval '12 seconds' THEN
  UPDATE public.pdv_print_station SET heartbeat_at=now() WHERE id=1;
 END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.pdv_ping_print_station(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.pdv_ping_print_station(uuid) TO authenticated;
