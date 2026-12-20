-- Read-only regression: closure notices must not count as completed attendance.
DO $$
DECLARE sample record;
BEGIN
 FOR sample IN SELECT * FROM (VALUES
  ('normal', 'auto', 'Infelizmente, hoje já encerramos nossos atendimentos! ❤️', NULL::text, false, true),
  ('sábado', 'auto', 'Olá! 😊 Estamos fora do horário de atendimento, pois dedicamos o sábado ao descanso', NULL::text, false, true),
  ('personalizado', 'auto', 'Texto personalizado de encerramento', 'stock-exhausted:turno:telefone', true, true),
  ('atendente', 'pdv', 'Infelizmente, hoje já encerramos nossos atendimentos!', 'stock-exhausted:turno:telefone', true, false),
  ('outra resposta automática', 'auto', 'Seu pedido está confirmado', 'confirmation:pedido', true, false),
  ('sem evidência', 'auto', 'Texto personalizado de encerramento', NULL::text, false, false),
  ('trabalho não automático', 'auto', 'Texto personalizado de encerramento', 'stock-exhausted:turno:telefone', false, false)
 ) AS cases(label,source,body,job_key,automatic,expected)
 LOOP
  IF public.wa_is_stock_closure_reply(sample.source,sample.body,sample.job_key,sample.automatic) IS DISTINCT FROM sample.expected THEN
   RAISE EXCEPTION 'Falha no retorno: %', sample.label;
  END IF;
 END LOOP;
END $$;