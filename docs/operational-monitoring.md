# Etapa 2 — saúde do sistema e recuperação sob demanda

A migração aditiva está preparada em `docs/operational-monitoring.sql`. Esta localização é intencional: **não entra automaticamente no journal de produção** antes de aprovação. Após validar o PR, registrar pelo fluxo de migrações Drizzle do projeto e aplicar de forma transacional. Não alterar agendas nem dados de produção.

- As duas funções retornam somente agregados ou booleanos, são SECURITY INVOKER e têm EXECUTE apenas para service_role.
- A função web de diagnóstico exige autenticação e verifica o papel administrador no banco antes de importar o cliente de serviço.
- O painel faz uma leitura ao abrir e nas atualizações manuais, sem polling. Zero não é mostrado quando o diagnóstico falha; última leitura preservada.
- O cron atual continua a cada minuto. Uma consulta de existência permite pular workers vazios, preservando expiração de estoque, leases vencidos, recuperação de webhooks e expiração de notificações. Se a RPC não estiver instalada ou falhar, os workers originais são executados. O gate não substitui leases nem bloqueios.
- A fila externa é distinta das entregas internas. Não limpar ou reenviar automaticamente os registros antigos sem investigação específica.

## Verificação após aplicação autorizada
1. Conferir `to_regprocedure('public.ultrabrasa_read_recovery_work_v1()')` e `to_regprocedure('public.ultrabrasa_read_operational_health_v1()')`.
2. Verificar `has_function_privilege` para service_role (true), anon e authenticated (false); nenhuma função SECURITY DEFINER.
3. Executar ambas como serviço e conferir resultado somente agregado; testar administrador e perfis sem autorização via endpoint web.
4. Verificar que filas realmente vazias não invocam workers; simular uma fila pendente em ambiente de teste, inclusive webhook que cria novo job e lease vencido.
5. Comparar chamadas e duração do processamento antes/depois, mantendo a mesma agenda e alertas.
6. Publicar somente após validação da migração e aprovação. Se houver indisponibilidade do gate, a recuperação original continua automaticamente.
