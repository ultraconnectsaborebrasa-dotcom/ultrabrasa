-- The earlier fixture ends with an intentionally disabled station.
SELECT public.pdv_pair_print_station('10000000-0000-0000-0000-000000000003','Synthetic station');
DO $$ DECLARE before_count bigint; BEGIN
 SELECT count(*) INTO before_count FROM public.pdv_print_jobs;
 IF has_function_privilege('anon','public.pdv_ping_print_station(uuid)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous ping'; END IF;
 IF public.pdv_ping_print_station('10000000-0000-0000-0000-000000000002') THEN RAISE EXCEPTION 'Wrong device accepted'; END IF;
 IF NOT public.pdv_ping_print_station('10000000-0000-0000-0000-000000000003') THEN RAISE EXCEPTION 'Paired device rejected'; END IF;
 IF NOT (public.pdv_print_station_status()->>'online')::boolean THEN RAISE EXCEPTION 'Heartbeat not visible'; END IF;
 IF before_count<>(SELECT count(*) FROM public.pdv_print_jobs) OR EXISTS(SELECT 1 FROM public.pdv_print_jobs WHERE state='claimed') THEN RAISE EXCEPTION 'Heartbeat modified queue'; END IF;
END $$;
SELECT set_config('test.staff_role','operator',false);
DO $$ BEGIN
 BEGIN PERFORM public.pdv_ping_print_station('10000000-0000-0000-0000-000000000003'); RAISE EXCEPTION 'Operator ping accepted';
 EXCEPTION WHEN OTHERS THEN IF SQLERRM NOT LIKE 'Sem permissão%' THEN RAISE; END IF; END;
END $$;
