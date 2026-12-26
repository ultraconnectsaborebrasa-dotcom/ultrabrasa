-- Migration aditiva: configuração isolada. Aplicar pelo gerenciador de migrações do Lovable.
CREATE TABLE IF NOT EXISTS public.delivery_district_config (
 id integer PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 1, districts jsonb NOT NULL
);
ALTER TABLE public.delivery_district_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.delivery_district_config FROM PUBLIC,anon,authenticated;
INSERT INTO public.delivery_district_config(id,districts) VALUES(1,$districts$[{"id":"distrito-1","name":"Distrito 1","color":"#38bdf8","order":1,"neighborhoods":["Rosa Neto","Stela Reis","Vila Olímpica","Paquetá","Thiago de Melo 1","Thiago de Melo 2","Alecrim 1","Alecrim 2","Arnaldão","Arivaldo Reis","Alegria","Vista Alegre","Nacional"],"contour":[{"lat":-16.354,"lng":-39.59},{"lat":-16.354,"lng":-39.554},{"lat":-16.375,"lng":-39.554},{"lat":-16.375,"lng":-39.59}]},{"id":"distrito-2","name":"Distrito 2","color":"#a78bfa","order":2,"neighborhoods":["Juca Rosa","Nova Eunápolis","Sapucaeira","Distrito Industrial","Jardins Amendoeira","Corrida de Cavalo","Rede Luz"],"contour":[{"lat":-16.326,"lng":-39.602},{"lat":-16.326,"lng":-39.556},{"lat":-16.354,"lng":-39.556},{"lat":-16.354,"lng":-39.602}]},{"id":"distrito-3","name":"Distrito 3","color":"#34d399","order":3,"neighborhoods":["Santa Lúcia","Gusmão","Centro","Centauro","Nova Esperança","Parque das Flores","Colonial","Renovação I","Renovação II","Renovação III","Itapoã","Urbis 1","Urbis 2","Jardim América","Vivendas Costa Azul","Jardins de Eunápolis","Edgar Trancoso","Jardins das Acácias","Talismã","Alamar","Antares","Aldeia do Bosque","Costa Rica"],"contour":[{"lat":-16.354,"lng":-39.62},{"lat":-16.354,"lng":-39.59},{"lat":-16.399,"lng":-39.59},{"lat":-16.399,"lng":-39.62}]},{"id":"distrito-4","name":"Distrito 4","color":"#f472b6","order":4,"neighborhoods":["Pequi","Minas Gerais","Recanto das Árvores 1","Recanto das Árvores 2","Santa Isabel","Moisés Reis","Motor","Ivan Moura","Dinah Borges","Alto da Boa Vista","Encanto das Águas I","Encanto das Águas II","Cajueiro","Santa Edwiges","Urbis 3","Niterói I","Niterói II","Niterói III"],"contour":[{"lat":-16.375,"lng":-39.59},{"lat":-16.375,"lng":-39.55},{"lat":-16.408,"lng":-39.55},{"lat":-16.408,"lng":-39.59}]}]$districts$::jsonb) ON CONFLICT(id) DO NOTHING;
CREATE OR REPLACE FUNCTION public.delivery_district_neighborhood_key(value text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
DECLARE n text;
BEGIN
 n:=trim(regexp_replace(translate(lower(value),'áàãâäéèêëíìîïóòõôöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'\s+',' ','g'));
 n:=regexp_replace(n,' (iii|03)$',' 3'); n:=regexp_replace(n,' (ii|02)$',' 2'); n:=regexp_replace(n,' (i|01)$',' 1');
 RETURN CASE n
 WHEN 'estela reis' THEN 'stela reis' WHEN 'santa izabel' THEN 'santa isabel'
 WHEN 'dina borges' THEN 'dinah borges' WHEN 'dinah borges 1' THEN 'dinah borges' WHEN 'dinah borges 2' THEN 'dinah borges' WHEN 'dinah borges 3' THEN 'dinah borges'
 WHEN 'niteroi' THEN 'niteroi 1' WHEN 'renovacao' THEN 'renovacao 1' WHEN 'encanto das aguas' THEN 'encanto das aguas 1'
 WHEN 'recanto das arvores' THEN 'recanto das arvores 1' WHEN 'recantos das arvores' THEN 'recanto das arvores 1' WHEN 'recantos das arvores 1' THEN 'recanto das arvores 1' WHEN 'recantos das arvores 2' THEN 'recanto das arvores 2'
 WHEN 'ariosvaldo reis' THEN 'arivaldo reis' WHEN 'arisvaldo reis' THEN 'arivaldo reis' WHEN 'alicrim' THEN 'alecrim 1' WHEN 'alecrim' THEN 'alecrim 1' WHEN 'alicrim 1' THEN 'alecrim 1' WHEN 'alicrim 2' THEN 'alecrim 2'
 WHEN 'jardins da acacias' THEN 'jardins das acacias' WHEN 'alto do boa vista' THEN 'alto da boa vista' WHEN 'santa edwirgens' THEN 'santa edwiges' ELSE n END;
END $$;
CREATE OR REPLACE FUNCTION public.read_delivery_district_config() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT (public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'cashier') OR public.has_role(auth.uid(),'courier')) THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 RETURN (SELECT jsonb_build_object('revision',revision,'districts',districts) FROM public.delivery_district_config WHERE id=1);
END $$;
CREATE OR REPLACE FUNCTION public.save_delivery_district_config(p_revision bigint,p_districts jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE z jsonb; p jsonb; n text; k text; seen text[]:='{}'; i integer:=0; result jsonb;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(),'admin') THEN RAISE EXCEPTION 'Sem permissão'; END IF;
 IF p_districts IS NULL OR jsonb_typeof(p_districts)<>'array' OR jsonb_array_length(p_districts)<>4 THEN RAISE EXCEPTION 'São necessários quatro distritos'; END IF;
 FOR z IN SELECT value FROM jsonb_array_elements(p_districts) LOOP
  i:=i+1;
  IF z->>'id' IS DISTINCT FROM 'distrito-'||i OR z->>'order' IS DISTINCT FROM i::text OR
   coalesce(length(trim(z->>'name')),0) NOT BETWEEN 1 AND 80 OR coalesce(z->>'color','') !~ '^#[0-9A-Fa-f]{6}$' OR
   jsonb_typeof(z->'neighborhoods') IS DISTINCT FROM 'array' OR jsonb_typeof(z->'contour') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Distrito inválido'; END IF;
  IF jsonb_array_length(z->'neighborhoods')>150 OR jsonb_array_length(z->'contour') NOT BETWEEN 3 AND 200 THEN RAISE EXCEPTION 'Limite de bairros ou pontos inválido'; END IF;
  IF EXISTS(SELECT 1 FROM jsonb_array_elements(z->'neighborhoods') a(value) WHERE jsonb_typeof(a.value)<>'string') THEN RAISE EXCEPTION 'Bairro inválido'; END IF;
  FOR n IN SELECT value FROM jsonb_array_elements_text(z->'neighborhoods') LOOP
   k:=public.delivery_district_neighborhood_key(n);
   IF k IS NULL OR length(k)=0 OR length(n)>120 OR k=ANY(seen) THEN RAISE EXCEPTION 'Bairro duplicado ou inválido: %',n; END IF;
   seen:=array_append(seen,k);
  END LOOP;
  FOR p IN SELECT value FROM jsonb_array_elements(z->'contour') LOOP
   IF jsonb_typeof(p->'lat') IS DISTINCT FROM 'number' OR jsonb_typeof(p->'lng') IS DISTINCT FROM 'number' OR abs((p->>'lat')::numeric)>90 OR abs((p->>'lng')::numeric)>180 THEN RAISE EXCEPTION 'Ponto de contorno inválido'; END IF;
  END LOOP;
 END LOOP;
 UPDATE public.delivery_district_config SET districts=p_districts,revision=revision+1 WHERE id=1 AND revision=p_revision
 RETURNING jsonb_build_object('revision',revision,'districts',districts) INTO result;
 IF result IS NULL THEN RAISE EXCEPTION 'A configuração mudou. Recarregue antes de salvar.'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.delivery_district_neighborhood_key(text) FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.read_delivery_district_config() FROM PUBLIC,anon;
REVOKE ALL ON FUNCTION public.save_delivery_district_config(bigint,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.read_delivery_district_config() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_delivery_district_config(bigint,jsonb) TO authenticated;
