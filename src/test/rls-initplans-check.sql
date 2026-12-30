SET ROLE authenticated;
SELECT public.assert_read_access();
SELECT set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
EXPLAIN (ANALYZE, COSTS OFF, TIMING OFF) SELECT count(*) FROM public.whatsapp_messages;
RESET ROLE;
SET ROLE anon;
SELECT public.assert_read_access();
RESET ROLE;
