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

DO $$ DECLARE a jsonb; rejected boolean:=false; BEGIN
 a:=public.catalog_delivery_coordinates('{"notAtLocation":true,"street":"Rua A","number":"18","neighborhood":"Centro","reference":"Portão azul","latitude":"-16","longitude":"-39"}');
 IF a ? 'latitude' OR a ? 'longitude' OR a->>'reference' NOT LIKE '%sem GPS.%Portão azul%' THEN RAISE EXCEPTION 'GPS do cliente fora do local não foi descartado ou aviso perdido'; END IF;
 BEGIN PERFORM public.catalog_delivery_coordinates('{"notAtLocation":true,"street":"Rua A","number":"","neighborhood":"Centro"}'); EXCEPTION WHEN raise_exception THEN rejected:=true; END;
 IF NOT rejected THEN RAISE EXCEPTION 'Endereço incompleto aceito'; END IF;
 RAISE NOTICE 'Cliente fora do local: descarte de GPS, aviso e endereço obrigatório aprovados';
END $$;
