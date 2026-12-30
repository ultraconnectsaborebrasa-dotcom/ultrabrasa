# Etapas 39–50 — validação de eficiência e resiliência

Base implantada: 11e587ca01b0828b376d98e5c134a095bc79354f. Auditoria de produção somente SELECT em 30/12/2026: 158.725.811 bytes de banco, 19/60 conexões, zero deadlocks, 3.445.841.283 hits e 21.681 leituras de disco acumulados. As estatísticas são cumulativas, não uma medição de CPU. A tabela técnica job_run_details ocupa 67.518.464 bytes incluindo índices; isso não demonstra que toda essa área está viva ou pode ser devolvida ao disco. Não executar VACUUM FULL, REINDEX, remoção de histórico ou alteração da frequência de cron em produção sem diagnóstico separado.

- 39: RPC incremental instalada; manter preferência desligada por padrão. Medir no terminal admin opt-in, comparar estado e duração com modo legado; não alterar gravações.
- 40–41: fotos novas JPEG grandes já têm redimensionamento opt-in, lazy loading e cache HTTP; cardápio já tem single-flight servidor 3s, peer read e cache de consulta 20s. Não ampliar TTL de estoque/preços. Relógio de exibição público agora pausa em aba oculta e retoma imediatamente sem requisição nova.
- 42–43: revisar estatísticas de consultas e conexões; 19/60, sem deadlocks. Nenhum índice novo sem plano de execução e ensaio equivalente; não alterar Realtime ou fechar conexões ativas. Consultas de infraestrutura Realtime têm grande volume acumulado; não reduzir GPS.
- 44: nenhuma nova compactação de transporte; medir JSON sem compressão, incluindo inventário quando aplicável. Não confundir caracteres com bytes de rede ou cobrança; cabeçalhos, protocolo, probe e fallback não incluídos.
- 45: cache privado já limitado no PR #61; teste do relógio confirma desmontagem e ausência de timer quando oculto. Não afirmar ausência de vazamentos sem perfil de heap prolongado.
- 46: preservar reconciliação de leitura, backoff e prazos existentes; sem reenvio automático de operações ambíguas. 
- 47: teste sintético de reconstrução de 2.000 pedidos em 30 revisões, não um teste de carga concorrente de produção. Executar carga concorrente somente em ambiente descartável com integrações reais desativadas.
- 48: teste real de backup pendente. Usar backup autorizado e restauração em banco isolado sem credenciais/conectores/cron/WhatsApp/fiscal/print; comparar contagens, chaves, invariantes financeiras, ACL, triggers, checksums e RTO/RPO; nunca restaurar sobre produção. Sem confirmação de acesso ao ambiente não executar.
- 49: preservar idempotência das submissões e leasing de impressão; teste existente de falha na confirmação não repete impressão. Não alterar política de reenvio ou permitir fallback automático após resposta ambígua.
- 50: painel de Saúde mostra tempo das chamadas e tamanhos amostrados do piloto por terminal, sem dados de clientes, armazenamento ou consultas extras. Comparar picos equivalentes por 48–72h e estatísticas de CPU/RAM/transferência da plataforma; decisão de ativar piloto global somente depois. 

Rollback: desativar a preferência local do delta e reverter o commit/PR web pelo GitHub, sem reescrever histórico. Nenhuma migração, alteração de dados, mensagem, impressão real, APK, GPS ou plano é solicitada neste PR.
