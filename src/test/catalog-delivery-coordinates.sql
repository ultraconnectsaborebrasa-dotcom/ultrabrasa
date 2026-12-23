DO $$ DECLARE a jsonb; rejected boolean; BEGIN
 a:=public.catalog_delivery_coordinates('{"latitude":"-16.37","longitude":"-39.58"}');
 IF a->>'latitude'<>'-16.37' OR a->>'longitude'<>'-39.58' THEN RAISE EXCEPTION 'Ponto não preservado'; END IF;
 FOREACH a IN ARRAY ARRAY['{}'::jsonb,'{"latitude":"-16"}'::jsonb,'{"latitude":"NaN","longitude":"-39"}'::jsonb,'{"latitude":"91","longitude":"-39"}'::jsonb,'{"latitude":"-16","longitude":"181"}'::jsonb] LOOP
 rejected:=false;
 BEGIN PERFORM public.catalog_delivery_coordinates(a); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Coordenadas inválidas aceitas: %',a; END IF;
 END LOOP;
 RAISE NOTICE 'Seis cenários de coordenadas aprovados';
END $$;
