CREATE OR REPLACE FUNCTION public.catalog_delivery_coordinates(a jsonb) RETURNS jsonb LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$ DECLARE lat double precision; lng double precision; BEGIN
 IF a->'notAtLocation' = 'true'::jsonb THEN
  IF btrim(coalesce(a->>'street',''))='' OR btrim(coalesce(a->>'number',''))='' OR btrim(coalesce(a->>'neighborhood',''))='' THEN RAISE EXCEPTION 'Informe rua, número e bairro'; END IF;
  RETURN jsonb_build_object('notAtLocation',true,'reference','Cliente não está no local da entrega · Endereço digitado, sem GPS.' || CASE WHEN btrim(coalesce(a->>'reference',''))<>'' THEN ' '||left(btrim(a->>'reference'),90) ELSE '' END);
 END IF;
 IF coalesce(a->>'latitude','')='' OR coalesce(a->>'longitude','')='' THEN RAISE EXCEPTION 'Ative a localização para enviar seu pedido de entrega'; END IF;
 BEGIN lat:=(a->>'latitude')::double precision; lng:=(a->>'longitude')::double precision; EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN RAISE EXCEPTION 'Localização inválida. Ative novamente a localização'; END;
 IF NOT (lat BETWEEN -90 AND 90) OR NOT (lng BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'Localização inválida. Ative novamente a localização'; END IF;
 RETURN jsonb_build_object('latitude',lat::text,'longitude',lng::text);
END $$;
REVOKE ALL ON FUNCTION public.catalog_delivery_coordinates(jsonb) FROM PUBLIC;