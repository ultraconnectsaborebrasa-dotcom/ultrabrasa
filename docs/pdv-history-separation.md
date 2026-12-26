# Etapa 4 — reduzir pacote do PDV sem remover histórico

## Diagnóstico em 26/12/2026 (produção, SELECT somente)
- 1.306 pedidos, 1.661.676 bytes em JSON textual, revisão 8665.
- 662 pedidos com status terminal e criação anterior a 14 dias, 794.471 bytes.
- 502 com saída externa em pending/failed/sending, 43 cancelados protegidos, 1 com comprovante pendente (exclusões podem se sobrepor).
- 148 elegíveis apenas na triagem preliminar, ~149.985 bytes (~9% do pacote). **Não são autorização para mover dados**.
- Integração externa: 999 pending (todos sem tentativas), 18 failed (máximo 3.360 tentativas). Não limpar nem reenviar.
- 66 funções SQL públicas fazem referência a pdv_state no corpo, 11 gatilhos ativos na tabela. A detecção textual não substitui revisão de dependências transitivas.
- `guard_terminal_pdv_orders` bloqueia remoção de cancelados; `save_pdv_state` valida revisão otimista e recebe o estado completo. `read_pdv_cashier` já restringe pedidos a ativos/recentes; `search_pdv_order_history` busca no pacote completo com regras de permissão.
- `pdv-history-preflight.sql` permite reproduzir os agregados sem expor clientes, telefones ou pedidos.

## Decisão
Adiar arquivamento físico. Não desativar gatilhos, não contornar guardas, nem tratar status entregue/pago como garantia de quitação/fiscal. Manter a tabela original como fonte única, inclusive para clientes antigos e RPCs.

## Alternativa: transporte incremental por revisão
1. Prova de conceito local em `src/lib/pdv-delta.ts`, ainda **não integrada nem habilitada**. Envelope exige revisão base exata, revisão nova, lista ordenada de IDs, upserts completos, exclusões explícitas e campos compartilhados sem draft. O merge preserva rascunho local, rejeita incoerências e nunca escreve no banco.
2. Próximo PR: RPC de leitura versionada (SECURITY INVOKER com RLS/admin atuais, search_path vazio, sem EXECUTE público). A leitura inicial devolve snapshot e inventário de hashes dos pedidos em uma mesma visão consistente; leituras posteriores recebem inventário anterior com IDs e hashes opacos gerados pelo banco, retornam dados alterados + ordem + campos compartilhados. Usar digest forte sobre representação JSONB do próprio banco; não comparar serializações JS com SQL. Limitar tamanho/quantidade das entradas, validar tipos e IDs repetidos; comparar custo CPU/rede em ambiente de teste. Quando delta não compensa, retornar snapshot completo. Não persistir cópia global em cada revisão sem medir.
3. Integrar no cliente somente quando a base confirmada existir e não houver salvamento pendente; invalidar no logout, troca de papel, falha, alteração local ou divergência. Se RPC ausente/inválida, versão antiga, erro de rede, hash/inventário incompatível ou revisão obsoleta, usar leitura completa atual. Não alterar salvamento nesta fase; não aplicar delta sobre rascunho/estado otimista. Respeitar requisições concorrentes, impressão de cozinha uma vez, status da conexão e sincronização de outros terminais.
4. Testar duas sessões admin, caixa/entregador sem acesso indevido, múltiplos pedidos alterados, mudança de estoque, edição de pedido antigo, cancelamento, QR, baixa, nota fiscal, reconexão, relatório histórico, corrida com gravação e atualização fora de ordem. Em teste, comparar estado reconstruído com snapshot canônico por igualdade JSON, inclusive campos desconhecidos. Medir bytes, CPU/latência e chamadas em períodos equivalentes antes de ativar.
5. Liberar por flag desligada por padrão com fallback completo e rollback imediato. Só depois avaliar aviso Realtime leve e payload de salvamento parcial com novo contrato de concorrência. Não alterar ou remover a assinatura do RPC legado.
6. Arquivamento físico, se ainda necessário, exige migração aditiva, snapshot/backup restaurável, dual-read e dual-write transacionais, inventário de dependências e reconciliação por ID, contagem, valores e status; migração de amostra em ambiente isolado, teste de fiscal/acerto/estorno, reversão validada e aprovação explícita. Nada será movido enquanto as dependências continuarem.

## Limitações
A economia de 9% é uma estimativa textual teórica da triagem, não economia da fatura. A prova de conceito não produz economia até existir RPC validada e integração. Nenhuma alteração no banco, cron, APK, PDV ativo ou fila externa neste PR.
