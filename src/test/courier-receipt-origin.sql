-- Read-only regression: every passed value must be true; no sales are changed.
SELECT name, public.courier_receipt_category(payment, 2000, departed, saved) = expected AS passed
FROM (VALUES
 ('dinheiro recebido no app', '{"courierId":"courier-a","method":"Dinheiro"}'::jsonb, to_timestamp(1), NULL::text, 'cash'),
 ('Pix recebido no app', '{"courierId":"courier-a","method":"Pix"}'::jsonb, to_timestamp(1), NULL::text, 'card'),
 ('dinheiro baixado pela loja em rota', '{"method":"Dinheiro"}'::jsonb, to_timestamp(1), NULL::text, 'store'),
 ('comprovante Pix baixado pela loja em rota', '{"courierId":null,"method":"Pix"}'::jsonb, to_timestamp(1), NULL::text, 'store'),
 ('dinheiro da loja em turno encerrado com categoria antiga', '{"method":"Dinheiro"}'::jsonb, NULL::timestamptz, 'cash', 'store'),
 ('Pix da loja em turno encerrado com categoria antiga', '{"method":"Pix"}'::jsonb, NULL::timestamptz, 'card', 'store'),
 ('pagamento da loja anterior à saída', '{"method":"Pix"}'::jsonb, to_timestamp(3), NULL::text, 'prepaid'),
 ('pagamento antecipado preservado após saída do turno', '{"method":"Pix"}'::jsonb, NULL::timestamptz, 'prepaid', 'prepaid'),
 ('comprovante não confirmado não vira recebido', '{"method":"Pix","verification":"unverified"}'::jsonb, to_timestamp(1), NULL::text, 'unverified')
) AS cases(name, payment, departed, saved, expected);