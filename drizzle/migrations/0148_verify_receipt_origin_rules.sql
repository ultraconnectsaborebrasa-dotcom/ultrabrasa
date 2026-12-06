COMMENT ON FUNCTION public.courier_receipt_category(jsonb,bigint,timestamptz,text) IS 'Classifies receipts by payment-level courier attribution, never by departure time; saved shift categories do not override receipt origin.';
DO $$
DECLARE c record;
BEGIN
 FOR c IN SELECT * FROM (VALUES
 ('dinheiro recebido no app','{"courierId":"courier-a","method":"Dinheiro"}'::jsonb,to_timestamp(1),NULL::text,'cash'),
 ('Pix recebido no app','{"courierId":"courier-a","method":"Pix"}'::jsonb,to_timestamp(1),NULL::text,'card'),
 ('dinheiro da loja em rota','{"method":"Dinheiro"}'::jsonb,to_timestamp(1),NULL::text,'store'),
 ('Pix da loja em rota','{"courierId":null,"method":"Pix"}'::jsonb,to_timestamp(1),NULL::text,'store'),
 ('dinheiro da loja em turno encerrado','{"method":"Dinheiro"}'::jsonb,NULL::timestamptz,'cash','store'),
 ('Pix da loja em turno encerrado','{"method":"Pix"}'::jsonb,NULL::timestamptz,'card','store'),
 ('loja antes da saida','{"method":"Pix"}'::jsonb,to_timestamp(3),NULL::text,'prepaid'),
 ('antecipado preservado','{"method":"Pix"}'::jsonb,NULL::timestamptz,'prepaid','prepaid'),
 ('nao confirmado','{"method":"Pix","verification":"unverified"}'::jsonb,to_timestamp(1),NULL::text,'unverified')
 ) AS cases(name,payment,departed,saved,expected)
 LOOP
 IF public.courier_receipt_category(c.payment,2000,c.departed,c.saved) IS DISTINCT FROM c.expected THEN RAISE EXCEPTION 'Receipt-origin regression failed: %',c.name; END IF;
 END LOOP;
END $$;