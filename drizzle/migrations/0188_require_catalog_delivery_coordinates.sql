CREATE OR REPLACE FUNCTION public.catalog_delivery_coordinates(a jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$ DECLARE lat double precision; lng double precision; BEGIN
 IF coalesce(a->>'latitude','')='' OR coalesce(a->>'longitude','')='' THEN RAISE EXCEPTION 'Ative a localização para enviar seu pedido de entrega'; END IF;
 BEGIN lat:=(a->>'latitude')::double precision; lng:=(a->>'longitude')::double precision; EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RAISE EXCEPTION 'Localização inválida. Ative novamente a localização'; END;
 IF NOT (lat BETWEEN -90 AND 90) OR NOT (lng BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Localização inválida. Ative novamente a localização'; END IF;
 RETURN jsonb_build_object('latitude',lat::text,'longitude',lng::text);
END $$;
REVOKE ALL ON FUNCTION public.catalog_delivery_coordinates(jsonb) FROM PUBLIC;
DO $$ DECLARE d text; anchor text := 'IF typ=''Delivery'' AND (addr->>''street''='''''; BEGIN
 d:=pg_get_functiondef('public.catalog_place_order(uuid,jsonb)'::regprocedure);
 IF position(anchor IN d)=0 THEN RAISE EXCEPTION 'Ponto de validação do endereço não encontrado'; END IF;
 d:=replace(d,anchor,'IF typ=''Delivery'' THEN addr:=addr || public.catalog_delivery_coordinates(_order->''address''); END IF;'||chr(10)||' '||anchor);
 EXECUTE d;
END $$;