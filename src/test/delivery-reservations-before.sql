-- After installing the exact legacy function and wrapper, capture synthetic results.
SET ROLE authenticated;
DO $$ DECLARE actor integer; opt boolean; start_at timestamptz; BEGIN
 FOR actor IN 1..6 LOOP
  PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-'||lpad(actor::text,12,'0'),false);
  FOREACH opt IN ARRAY ARRAY[true,false,NULL::boolean] LOOP
   INSERT INTO public.ci_board_reference VALUES(actor,opt,public.ci_normalize_board(public.read_delivery_board_scoped(opt)));
  END LOOP;
 END LOOP;
 PERFORM set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',false);
 -- Timings are descriptive only; no speed threshold on variable CI hardware.
 start_at:=clock_timestamp();
 FOR i IN 1..5 LOOP PERFORM public.read_delivery_board_scoped(true); END LOOP;
 INSERT INTO public.ci_board_timing VALUES('legacy_5_reads',extract(epoch from clock_timestamp()-start_at)*1000);
END $$;
RESET ROLE;
