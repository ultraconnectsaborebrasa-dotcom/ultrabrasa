## Correção dos atalhos no Caixa
- [x] Destacar WhatsApp do cliente na Cozinha, Receber e Rotas/entregas; indicar quando falta telefone.
- [x] Acrescentar WhatsApp na montagem, adição de itens, edição, recebimento de novo pedido e baixa em lote.
- [x] Cozinha, Receber, Rotas, montagem, edição e baixa em lote abriram a conversa no navegador com dados fictícios; quatro testes passaram e compilação sem erros.

## WhatsApp nas comandas
- [x] Completar atalhos nas abas, Caixa e janelas de recebimento.
- [x] Mostrar o aviso do entregador com acesso à conversa, sem dar baixa.
- [x] 27 testes aprovados; Caixa, janela de baixa, abertura da conversa interna e celular conferidos com pedidos fictícios, sem mensagens ou pagamentos reais.

## Horários e observações organizados
- [x] Mostrar horário original e tempo nas comandas de Caixa, recebimento, cozinha, mesas e entregas.
- [x] Separar visualmente tempo e observações humanas; retirar repetições dos recados automáticos sem alterar os registros.
- [x] 52 testes aprovados; Caixa, cozinha e janela de baixa conferidos no navegador com comandas fictícias, inclusive celular sem rolagem lateral; nenhuma venda ou pagamento real alterado.

## Áudios como mensagens de voz
- [x] Usar envio oficial de mensagem de voz para OGG/Opus nos avisos de estoque e fluxos, preservando MP3/M4A como áudio comum.
- [x] Informar o formato necessário nos dois editores; indicador de gravação não documentado pelo WhatsApp oficial, sem inventar um envio incompatível.
- [x] 70 testes aprovados e compilação sem erros; orientações conferidas nos dois editores no navegador, sem salvar configurações ou enviar mensagens reais.
- [ ] Conferir aparência e recepção da mensagem de voz no WhatsApp após publicar; depende de áudio OGG/Opus e aparelho real. Indicador “gravando áudio” não disponível na documentação oficial.

## Mensagens iniciais e estoque esgotado
- [x] Mostrar textos atuais completos e permitir editar aberturas por horário.
- [x] Anexar foto, áudio ou vídeo ao aviso normal e ao aviso de descanso, com envio protegido.
- [x] 96 testes aprovados; editor conferido no navegador com inclusão e remoção de áudio simuladas, sem salvar configurações reais ou enviar mensagens. Compilação sem erros.

## Confirmação da Luciana — endereço Caminho 5
- [x] Corrigir o endereço aceito no resumo, mas recusado pela gravação; incluir Caminho, BR e abreviação R sem afrouxar as demais validações.
- [x] Teste da função instalada passou com quatro endereços válidos, endereço inválido, repetição e pausa humana; fixtures desfeitas. 68 testes de atendimento e confirmação aprovados.
- [x] Conversa real localizada no WhatsApp do PDV pelo navegador, sem mensagens ou alterações de atendimento.
- [x] Titular decidiu que a equipe lança o pedido manualmente; nenhum pedido foi criado pelo sistema e a conversa segue com a equipe.

## Edição da Marmita do Dia
- [x] Troca de foto diretamente na oferta, compartilhada com o cardápio digital, usando o envio e a autorização existentes.
- [x] Título, carnes, descrição e acompanhamentos reunidos no mesmo editor.
- [x] 35 testes passaram; envio de foto, título, carnes e acompanhamentos conferidos no navegador com respostas simuladas, sem alterar o cardápio real. Editor no celular sem rolagem lateral.

## QR code nas comandas da noite
- [x] Impressão com código privado por entrega e leitura na conta do motoboy.
- [x] Designação atômica com ponto aberto, sem assumir entrega de outro motoboy ou alterar pagamento.
- [x] 24 testes e cenários transacionais de permissões, repetição e etapas passaram; câmera simulada leu QR no navegador. Registros de teste desfeitos.
- [ ] Conferir impressão física e câmera do celular após publicação. APK atual não tem autorização de câmera; usar Chrome até atualização do APK.

## Observações reais e busca de entregas
- [x] Separar metadados automáticos e destacar instruções reais em todas as comandas.
- [x] Busca direta em Rotas por cliente, endereço, telefone e pedido, incluindo concluídas e responsável.
- [x] 48 testes aprovados; busca por nome, endereço, telefone e pedido, concluída com motoboy e observações reais conferidas no navegador com respostas simuladas, sem gravações.

## Confirmação duplicada no WhatsApp
- [x] Identificar duas confirmações do mesmo pedido pelos caminhos PDV e aceite do WhatsApp.
- [x] Aplicar trava única por pedido antes de criar a confirmação e a chave Pix, preservando mensagens manuais e histórico.
- [x] Testes transacionais passaram nos dois caminhos, com confirmação enviada, Pix separado e mensagens manuais; dados fictícios desfeitos. Fila sem duplicados pendentes.

## Edição e cancelamento de vendas finalizadas
- [x] Edição no Histórico e nas etapas finais preserva pagamentos e etapa; diferenças, estoque e auditoria validados.
- [x] Cancelar venda no Histórico e Finalizados do Caixa, com motivo obrigatório, confirmação e pagamentos preservados.
- [x] 27 testes passaram; quatro etapas validadas em transação desfeita e tela administrativa exercitada com gravações interceptadas. Nenhuma venda real alterada.
- [ ] Publicar e conferir no Caixa da equipe; depende da publicação e da conta Caixa. Notas reais e vendas diretas de entregadores continuam protegidas.

## Turnos, conferência do caixa, baixa e acertos quinzenais
- [x] Acertos dos motoboys: visão quinzenal e "Marcar pago" em um toque.
- [x] Baixa da comanda: gravar e mostrar quem deu baixa; encerrar comprovante pendente do mesmo cliente sem criar pagamento nem concluir entrega.
- [x] Valores por turno (Manhã/Noite) no histórico e no caixa do administrador.
- [x] Conferência cega do usuário Caixa na abertura e na saída, com painel só do administrador.
- [x] Testes das telas e verificação no banco com dados de teste desfeitos; nenhuma comanda real alterada.
- [ ] Publicar e conferir com o usuário Caixa e uma baixa real; depende da publicação e do acesso da equipe. Não conferido no navegador.

## Confirmação do PDV sem conversa anterior
- [x] Corrigir indicador Pix vazio na gravação e aceitar o legado sem gerar cobrança ou reenviar histórico.
- [x] 44 testes aprovados, incluindo indicador vazio e modelo para cliente que nunca mandou mensagem; sem envio real.
- [ ] Conferir entrega real após publicação; depende de novo pedido e resposta do WhatsApp.

## Cliente fora do endereço da entrega
- [x] Opção no cardápio, descarte de GPS incorreto e aviso no endereço para loja e entregador.
- [x] Testes de localização e validação no banco aprovados, sem alterar pedidos reais.
- [ ] Conferir em pedido real após publicar; cardápio está pausado, preservado sem reabrir a loja.

## Finalização direta do entregador
- [x] Retirar a segunda confirmação após recebimento ou relato, preservar pagamento isolado e exigir resposta válida.
- [x] 27 testes aprovados; navegador confirmou recebimento e relato concluindo sem janela repetida, com respostas simuladas e sem alterar pedidos reais.
- [ ] Publicar e conferir no celular; depende da publicação e do aparelho.

## Endereço e pedido da Meire
- [x] Reconhecer BR-101, imóvel 261, Matinha e referência da empresa em mensagem única, preservando quantidade e Pix; testes aprovados.
- [x] Pedido único registrado; equipe aceitou como comanda #1304, Pronto, Pix pendente. Endereço persistido e comanda na tela conferidos.
- [ ] Publicar e conferir novo endereço recebido no WhatsApp; depende da publicação e de nova mensagem.

## Confirmação dos pedidos do PDV
- [x] C1674: confirmação enviada às 10h38 e lida; não reenviar.
- [x] Incluir confirmação única para novos pedidos registrados no PDV com telefone, sem depender de pagamento e sem disparar histórico.
- [x] Sete cenários de fila no banco passaram com todos os dados de teste desfeitos; testes do processamento e personalização aprovados.
- [ ] Publicar e conferir novo pedido real do PDV; depende da publicação, de novo pedido e da janela/modelo aprovado do WhatsApp.

## Primeiro nome em todas as mensagens do robô
- [x] Personalizar mensagens nativas, textos editados, retorno, confirmação e legendas dos fluxos usando somente primeiro nome válido; omitir identidade inválida e preservar mensagens manuais sem marcador.
- [x] Preservar reconhecimento de abertura e deduplicação após personalização; 236 testes aprovados, compilação sem erros e editor conferido na sessão autorizada sem salvar configurações ou enviar mensagens reais.
- [ ] Publicar e conferir uma resposta real no WhatsApp; depende da publicação e de nova mensagem do cliente. Modelos aprovados pelo WhatsApp e áudio/vídeo gravados não foram alterados.

## Retorno de atendimentos no próximo expediente
- [x] Conferir fila atual e agenda ativa: 14 contatos aguardando domingo às 08h, condicionados à retomada normal e às proteções existentes.
- [x] Sete verificações no banco aprovaram encerramento normal, sábado e texto personalizado, preservando atendimento humano; 11 testes do retorno único e bloqueios passaram. Nenhuma mensagem real enviada.
- [x] Registrar somente novos contatos que chamaram durante o encerramento, sem importar listas antigas; captura persistida e deduplicada por próximo expediente.
- [x] Retorno fixo sem promoção pelo agendamento existente; checagem antes e após digitação, janela estrita de 24 horas, próximo expediente, pausas, pedidos e controles preservados. Resultados ambíguos não são reenviados.
- [x] 75 testes aprovados e verificações transacionais de horários, captura, deduplicação e privacidade desfeitas; processamento sem autenticação retornou 401 e build OK. Nenhuma mensagem real enviada.
- [x] Link obrigatório do cardápio incluído no aviso sem oferta; 41 testes do processamento aprovados e build OK, sem mensagem real enviada.
- [ ] Publicar e conferir retorno real; depende da publicação e de nova mensagem do cliente.

## NFC-e pelo Brasil NFe em homologação
- [x] Emissão de teste protegida com reserva única, consulta manual e arquivos, sem alterar vendas.
- [x] Área de notas no Administrador e Caixa; cadastro de CST PIS/COFINS com histórico administrativo.
- [x] 30 testes passaram, incluindo envio simulado, ausência de reenvio, dados fiscais e valores; tela administrativa no computador/celular conferida com pedido real e bloqueio fiscal, sem transmissão ou alteração.
- [x] Conferir planilha de 66 registros e importar 59 vínculos inequívocos, com auditoria: 48 validados conforme planilha e 11 pendentes; Marmita completa vinculada após confirmação do titular. Formatos e ausência de alterações do PDV/notas verificados.
- [x] Cadastrar Pão de alho como produção própria e os dois cadastros de Empada/Pastel conforme confirmação do titular: 64 perfis (53 validados, 11 pendentes), auditoria de cada inclusão e PDV/notas intactos verificados. Produtos não foram unidos.
- [ ] Quatro combos ainda exigem emissão por componentes, quantidades e rateio do preço sem duplicação do total.
- [ ] Adequar e testar tributação do emissor para PIS/COFINS 99 e CSOSN 500, com documentação do Brasil NFe e dados fiscais adicionais quando necessários. Nenhum código será trocado apenas para contornar bloqueios; emissão ainda impedida pelas validações atuais.
- [ ] Publicar e efetuar a primeira transmissão em homologação: depende de produtos validados pelo contador (incluindo PIS/COFINS), dados completos do destinatário no Delivery e empresa habilitada no Brasil NFe. Esta versão não contempla tributação com crédito, alíquotas ou ST; exige configuração complementar quando aplicável. Produção não habilitada.

## WhatsApp com proporções mais práticas
- [x] Reduzir cabeçalhos, lista e mensagens; conversa ocupa o espaço disponível com rolagem própria.
- [x] Agrupar ferramentas e ações secundárias, preservando filtros, robô e atendimento.
- [x] Computador 1280×1800, tela 890×674 e celular 390×844: busca, conversa e campo de mensagem visível conferidos sem envio; 34 testes das filas/consentimento aprovados e build OK.
- [ ] Publicar para aparecer no site oficial; depende da publicação.

## Encerramento temporário de estoque
- [x] Manter botão de encerramento manual e adicionar opção separada com retorno automático em três horas.
- [x] Prazo exato de três horas, ausência de retorno antecipado, troca para manual, desligamento e expiração única validados em transação desfeita; limites e permissões também testados. Controles conferidos na tela sem alterar o estado real.
- [ ] Publicar para a rotina existente executar o retorno no site oficial; a verificação pode variar cerca de um minuto.

## Convite manual de promoções
- [x] Saudação noturna preservada sem promoções; confirmação automática também sem convite.
- [x] Atalho individual para revisar convite humano e enviar manualmente; sim/não só com contexto comprovado.
- [x] 107 testes combinados do atendimento/controles e cinco cenários transacionais de consentimento revertidos aprovados; atalho conferido no computador/celular sem envio real.
- [ ] Publicar para o site oficial e conferir uma resposta real; depende da publicação e do cliente.

## Brilho giratório e botões do cardápio
- [x] Contorno dourado giratório nos destaques e pulsação suave nos botões de compra, com movimento reduzido respeitado.
- [x] Computador e celular confirmaram giro dourado, pulso da chamada, navegação, busca e ausência de rolagem lateral; movimento reduzido desliga animações. 21 testes das regras do cardápio aprovados. Estado real de pedidos pausados preservado.
- [ ] Publicar para aparecer no site oficial; depende da publicação.

## Pagamentos mensais e ponto manual em Rotas
- [x] Área administrativa por entregador e mês com dias, pontos, valores editáveis e pago/parcial/pendente.
- [x] Registro/correção manual administrativa com justificativa, auditoria, revisão e bloqueio de duplicidade/sobreposição; saída mantém regras existentes.
- [x] 20 testes aprovados; computador/celular com entregador temporário confirmou ponto manual, ajuste R$ 70, parcial R$ 20, pago/pendente, persistência e duplicidade bloqueada. Dados temporários removidos; nenhum acerto real alterado.
- [ ] Publicar para aparecer no site oficial e nos aplicativos; depende da publicação.

## Cardápio digital premium e didático
- [x] Vitrine editorial direta com fotos reais ampliadas, produto em primeiro lugar no celular, chamada única para pedir, contorno dourado pulsante nos destaques, busca, categorias e três passos; preços, estoque, horários e bebidas somente no carrinho preservados.
- [x] Imagens externas com falha passam a usar apresentação reserva, sem foto quebrada; nenhum produto, preço ou disponibilidade foi alterado.
- [x] Computador e celular conferidos sem erros ou rolagem lateral; três destaques reais, busca com um resultado para “Banana” e 64 produtos conferidos. Vinte e seis testes aprovados; publicação necessária para o endereço oficial.

## Recebimento na finalização e retomada da conta
- [x] Abrir conferência de recebimento diretamente ao confirmar entrega pendente; selecionar forma ou relato e só depois confirmar a entrega.
- [x] Retomar renovação de sessão ao voltar da tela bloqueada ou reconectar; falha de rede não deve pedir novo login como se a conta tivesse saído.
- [x] 25 testes aprovados; computador/celular com solicitações simuladas confirmaram forma Dinheiro, relato sem pagamento e segunda confirmação. Falha temporária e retomada automática testadas; conta preservada após eventos de retomada e recarga, sem alterar dados reais.
- [ ] Publicar e conferir inatividade/bloqueio em aparelho físico; depende da publicação e do celular.

## Localização obrigatória e Ponto/GPS moderno
- [x] Impedir pausa pelo navegador, APK e funções protegidas enquanto houver turno aberto; saída desativa e apaga a posição ao vivo.
- [x] Ativar automaticamente após a entrada, priorizar GPS de alta precisão e apresentar estado, horário e precisão sem controles ambíguos.
- [x] Modernizar a área do entregador com navegação e cartões diretos, sem alterar entregas, recebimentos ou acertos.
- [x] 18 testes web e 9 Android aprovados; banco validado em transação desfeita. Fluxo móvel real com conta fictícia confirmou entrada, precisão de 7 m, bloqueio e saída, sem erros ou overflow; dados removidos. APK v9 compilado, lint aprovado, alinhado e assinado com a mesma chave da v8, salvo em Arquivos.
- [ ] Publicar o site, instalar a v9 e conferir GPS físico/bateria em aparelho real; depende da publicação e do aparelho.

## Rotas diretas e nova designação
- [x] Mapa e designação no início, números maiores nos pontos, legenda e detalhes ao selecionar; controles adicionais recolhidos.
- [x] Retirada individual por Administrador/Caixa com confirmação, motoboy esperado, auditoria e proteção de vendas/pagamentos/estoque.
- [x] 29 testes web aprovados; teste transacional revertido validou permissões, designação desatualizada, retorno à fila, outra entrega preservada, estoque físico, venda e nova designação. Computador/celular conferidos com entregas simuladas e mapa Google carregado; retirada e escolha de outro motoboy exercitadas, sem alterar entregas reais.
- [ ] Publicar para atualizar o site e os aplicativos; conferência em celular físico depende do aparelho.

## Localização sem copiar códigos
- [x] Ativação pela conta do entregador na v8, com troca automática privada, permissões do Android e pausa explícita preservadas; versões antigas orientam atualizar.
- [x] 23 testes web e 8 testes Android aprovados; compilação e lint aprovados. APK v8 íntegro, alinhado e assinado com a mesma chave da v7, salvo em Arquivos. Tela conferida com dados e falha de conexão simulados, sem alterar contas ou entregas reais.
- [ ] Publicar o site e instalar a v8, autorizando localização e avisos. GPS físico e bateria dependem de aparelho real.

## Rotas mais práticas
- [x] Destacar escolha da próxima parada no aplicativo e sequência na loja, preservando chegada, recebimento e permissões.
- [x] Computador e celular conferidos com entregas simuladas: segunda parada escolhida sem baixa, chegada bloqueia troca, recebimento obrigatório e sequência salva com mesmas entregas em solicitação interceptada; nenhum pedido real alterado. 27 testes aprovados e build OK.
- [ ] Publicar para atualizar o site e o aplicativo; depende da autorização do responsável.

## GPS e recebimento obrigatório do motoboy
- [x] Recuperar localização após ponto, falhas de conexão e mudança de provedor, preservando autorização e parada ao fechar.
- [x] Exigir resposta de recebimento para finalizar, com validação protegida e sem baixa automática; chamadas antigas individuais e de rota bloqueadas para o entregador.
- [x] 47 testes web aprovados, validações transacionais revertidas e tela móvel conferida com dados simulados; ponto iniciou GPS e finalização exigiu resposta, sem alterar pedidos reais. Relato de pagamento avisa a loja na mesma operação, sem pagamento automático. Android compilado, testes/lint aprovados, APK v7 assinado com mesma assinatura da v6, alinhado e salvo em Arquivos.
- [ ] Publicar o site e instalar a v8; o vínculo agora é automático, mantendo permissões. Conferência de GPS físico e bateria depende de celular real.

# Correções PDV UltraBrasa (horário de pico)

## Robô em novo expediente
- [x] Retomar na chegada de nova mensagem quando o pedido anterior está finalizado e pertence a expediente anterior; preservar pausas humanas, pedidos ativos e modo esgotado.
- [x] Nove verificações transacionais aprovadas e revertidas; 47 testes do atendimento/controle aprovados. Tela autorizada confirmou robô ligado e modo esgotado preservados; build OK. Nenhuma mensagem real enviada.
- [ ] Conferir uma nova mensagem da Ana no celular; a regra já está ativa, mas a recepção real depende do cliente voltar a chamar.

## Interface semelhante ao WhatsApp Web
- [x] Lista lateral de conversas, filtros das filas existentes e conversa integrada, com detalhes sob comando e navegação móvel.
- [x] Busca, filtros, abertura, detalhes e retorno móvel conferidos na sessão autorizada em 1280×1800 e 390×844, sem envios; 15 testes existentes aprovados e build OK.
- [ ] Publicar para atualizar a tela no site oficial; envio real não testado por se tratar somente de mudança visual.

## Autorização de promoções durante atendimento
- [x] Convite opcional somente após o aceite do pedido, junto da confirmação; abertura e montagem sem promoções, sem novo disparo e sem alterar pedidos.
- [x] Registrar comandos explícitos de aceite, recusa e cancelamento, com prova da mensagem e sincronização do cadastro de clientes.
- [x] Validar testes, armazenamento protegido e processamento com mensagens simuladas; teste transacional desfeito confirmou convite único, aceite, recusa, cancelamento e proteção contra mensagem antiga. Nenhuma mensagem real enviada.
- [ ] Publicar e conferir convite/resposta em um celular real; depende da publicação e do aparelho do usuário.

## Exportar contatos do WhatsApp
- [x] Preparar todos os contatos cadastrados com os nomes recebidos do perfil, sem duplicar números; download VCF exclusivo do administrador, sem modificar cadastros ou enviar mensagens.
- [x] Nove testes de nomes, números, paginação e autorização aprovados; download real de 1.770 contatos (183.458 bytes) pela tela administrativa, sem erros; 23 registros incompletos excluídos do arquivo. Build OK. Importação no celular depende do usuário; publicação necessária para o site oficial.

## Autorizações repetidas na impressão QZ
- [x] Corrigir nome do algoritmo para SHA256, compatível com a assinatura do servidor, sem expor a chave privada ou alterar cupons.
- [x] Permitir recuperar a assinatura na reconexão e distinguir assinatura disponível de confiança local no certificado.
- [x] 50 testes aprovados e build OK; tela autenticada enviou um teste com a biblioteca QZ oficial e conexão local simulada, certificado presente e assinatura SHA256 no envio. Sem pedidos reais alterados.
- [ ] Conferir impressão física e confiança do certificado no computador da Epson após publicação; depende do aparelho do usuário.

## Retorno ao QZ Tray
- [x] Reativar conexão, seleção física e impressão pelo driver via QZ para todos os cupons, mantendo margens, números e fila existentes; sem chave privada no navegador.
- [x] 20 testes aprovados e build OK; tela autenticada conectou ao QZ simulado, listou e selecionou Epson e enviou um teste 80 mm/42 colunas com margem esquerda de 6 mm, sem erros ou pedidos reais alterados.
- [ ] Publicar e conferir impressão física no computador com QZ Tray aberto e Epson ligada; autorizações do próprio QZ podem aparecer, sem janela de impressão do navegador.

## Epson sem QZ Tray
- [x] Retirada dependência do QZ, incluindo biblioteca e assinatura; todos os cupons usam janela de impressão do navegador, preservando formato e papel.
- [x] Configurações e Caixa atualizados; seleção da Epson acontece na janela do sistema, sem prometer descoberta USB ou impressão silenciosa pelo navegador.
- [x] 37 testes aprovados; build OK. Sessão administrativa real conferiu botão de teste, conteúdo 80 mm/42 colunas e liberação da fila após afterprint simulado. Nenhum pedido alterado. Impressão física não verificada; site oficial requer publicação.

## Remover atendentes com atividades abertas
- [x] Responsável escolheu apagar também pedidos e histórico vinculados, mesmo em andamento; manter confirmação explícita e contas administradoras protegidas.
- [x] Liberar exclusão completa de atendentes, com aviso sobre atividades abertas e limpeza dos vínculos, sem mudar a exclusão de clientes/entregadores; função instalada e conferida no banco.
- [x] Cinco testes da tela aprovados; teste transacional desfeito validou pedido aberto, entrega em rota, confirmação, administrador protegido, tombstone e preservação do restante do PDV. Conta fictícia com entrega em rota excluída pela tela, ausência confirmada após reabrir e no banco; resíduos removidos. Build OK. Nenhuma pessoa real excluída; publicação necessária para atualizar o aviso nas telas oficiais.

## Robô sem resposta após saudações seguidas
- [x] Identificado cancelamento da abertura de Sandes após Oi/Bom dia; fila sem falhas recentes, conta e robô ativos; resposta manual posterior preservada sem reenvio.
- [x] Abertura vinculada ao atendimento, não à primeira mensagem; nova mensagem atualiza a referência do lembrete, mantendo cancelamento de lembretes e proteção de atendimentos anteriores.
- [x] 68 testes aprovados e build OK; resposta automática real de Paulinha entregue/lida durante a análise, fila sem erros recentes; Sandes já recebeu resposta pelo celular, preservada sem duplicar. Correção de saudações seguidas validada por teste simulado, não por envio real; publicação necessária para atualizar o robô em uso.

## Numeração e prioridade das comandas por turno
- [x] Conferir identificação atual: os pedidos usam uma sequência compartilhada; abertura do caixa não identifica separadamente os turnos da cozinha.
- [x] Identificação operacional independente do pedido e da nota fiscal, com sequência atômica por turno salvo, continuidade ao reabrir e histórico preservado.
- [x] Número e turno em destaque na cozinha do Admin, Caixa e Atendente e no topo das vias, sem alterar configuração de impressão, permissões ou dados comerciais.
- [x] Teste no banco desfeito ao final: manhã e noite 01–03, continuidade, edição/etapa sem troca, novo turno em 01, histórico, pedidos antigos e dados comerciais intactos, duplicidade bloqueada; 30 testes de impressão aprovados e build OK.
- [ ] Conferir na tela real e na Epson física após publicar; dois caixas simultâneos foram cobertos pela trava única do banco, mas não por dois aparelhos reais.

## Separação da origem dos recebimentos
- [x] Somente pagamentos com atribuição ao próprio entregador entram no repasse/maquininha; baixas da loja ficam separadas, inclusive após saída e com categorias antigas em turnos encerrados, preservando vínculos e pagamentos.
- [x] Dez testes web e nove cenários do banco aprovados; acerto real de Daniel conferido: Pix de R$ 19,90 da comanda #556 em Baixa pela loja, sem repasse, detalhes abertos e nenhum erro ou pagamento alterado. Build OK; publicação das telas pendente.

## Economia de créditos sem interromper atendimento
- [x] Medir consumo de sete dias, saúde do banco, consultas repetidas e agendas existentes.
- [x] Pausar somente consultas de apresentação do Caixa/comprovantes quando a tela estiver oculta, sem alterar alertas, GPS, robô ou cadência visível.
- [x] Cinco testes aprovados; sessão administrativa confirmou zero leituras de comprovantes em nove segundos ocultos, dois ciclos de alertas preservados e uma leitura imediata no retorno, sem movimentar pagamentos; economia financeira depende de uso após publicação.

## Duas formas no botão Receber
- [x] Oferecer duas formas com valor inicial e restante calculado, mantendo as parcelas no registro e na impressão.
- [x] 13 testes aprovados; tela Receber conferida na apresentação de Caixa usando sessão autorizada do administrador: R$ 10,00 em Dinheiro e R$ 9,90 em Pix. Não foi enviada venda real nem confirmada impressão física; build OK.

## Número do WhatsApp na comanda montada pelo robô
- [x] Campo “WhatsApp do cliente” visível e editável em Balcão, Mesa e Retirada, com o número da conversa já preenchido ao tocar em “Montar pedido”; Delivery mantém o campo existente, sem duplicar.
- [x] Três testes aprovados e tela autenticada confirmou o número 557398597458 preenchido na comanda de balcão; caixa (papel de caixa) não conferido na tela porque a aba Caixa do administrador é a abertura de caixa. Publicação necessária para atualizar as telas oficiais.

## Endereços anteriores por WhatsApp
- [x] Oferecer endereços salvos pelo telefone na montagem Delivery, sem sobrescrever campos sem seleção; manter salvamento automático existente. Busca normaliza WhatsApp e ordena os endereços salvos mais recentes primeiro.
- [x] 19 testes aprovados; conta autorizada encontrou e selecionou endereço real, preencheu os campos e ocultou as opções ao limpar o telefone, sem criar vendas nem erros. Publicação necessária para atualizar as telas oficiais.

## Edição da comanda nos recebimentos
- [x] Coordenadas opcionais ausentes/nulas normalizadas na edição sem exigir ponto no mapa; coordenadas preenchidas inválidas continuam protegidas.
- [x] Edição nos cartões de recebimento do Caixa e no diálogo de baixa do Admin/Caixa, preservando a mesma comanda e as proteções de pagamento.
- [x] Regressão validada; conta real abriu a edição pela baixa da comanda #368, salvou os mesmos dados sem coordenadas e releu a mesma comanda após recarregar, sem erros ou mudanças nos itens, cliente, endereço e pagamento. Publicação necessária para atualizar o sistema oficial.

## Transferência e troca nos cartões dos motoboys
- [x] “Transferir” e “Trocar entrega” diretamente em “Entregas com” e nas paradas das rotas; confirmação mostra os dois destinos.
- [x] Troca atômica exclusiva Admin/Caixa com designações esperadas, reservas finais compatíveis e ponto aberto; preserva comandas, pagamentos, etapas e físico, com avisos normais e auditoria interna.
- [x] 40 testes aprovados e teste transacional revertido confirmou última marmita, falta de saldo, designação antiga e autorização. Troca de duas entregas fictícias executada na tela autenticada, persistiu após recarregar e diálogo celular sem rolagem lateral; zero erros. Dados fictícios removidos e ausência confirmada. Publicação necessária para atualizar as telas.

## Conferência do pedido C1193
- [x] Identificado resumo reenviado em 01/12 de pedido criado em 30/11, aceito como comanda 352, já pago e entregue; nenhuma venda duplicada ou pagamento alterado.
- [x] Recuperação do resumo limitada ao mesmo dia de Eunápolis; registros antigos sem data são removidos, preservando dados de contato. 25 testes aprovados, build OK e página no celular conferida sem reapresentar C1193; publicação necessária.
- [x] Responsável confirmou “Não, só conferir”; nenhum novo pedido será criado e a comanda original permanece inalterada.

## Planilha administrativa de acertos da equipe
- [x] Lançamentos exclusivos do Admin por pessoa: consumo, outras pendências e valores a pagar; quitação acumulada parcial/total e cancelamento com motivo e histórico, sem alterar vendas ou estoque.
- [x] Admin → Planilha de acertos integra turnos e pagamentos existentes sem duplicar valores; busca e filtro por pessoa, período, totais separados e tabela paginada, com atualização automática enquanto aberta.
- [x] 16 testes aprovados e teste transacional confirmou permissões, idempotência, saldo, cancelamento e turnos. Interface autenticada registrou consumo fictício R$ 25,90, acertou R$ 6,00, releu saldo R$ 19,90 após recarregar e quitou; formulário celular conferido sem overflow. Dados fictícios removidos e ausência confirmada; nenhum acerto real alterado. Publicação necessária.

## Remoção de itens e nova designação
- [x] Botão Remover visível; edição preserva a mesma comanda, devolve estoque da loja e libera reservas do entregador sem alterar sua carga física.
- [x] Nova designação acrescenta a parada à rota ativa do destinatário ou cria “Entregas · nome”, mantendo aviso normal e auditoria interna da troca.
- [x] 18 testes aprovados, build OK e teste transacional de redução/remoção/troca confirmou estoques, mesma entrega, segunda parada e aviso individual normal; tudo revertido e limpeza conferida. Navegação autenticada sem erros; nenhuma comanda não paga disponível para salvar pela interface, e recepção física da notificação não testada.

## Bebidas somente na finalização
- [x] Retirar a sugestão da primeira página e oferecer latas de R$ 6 e refrigerantes de 1 litro no carrinho, respeitando os preços e a disponibilidade reais.
- [x] Oito testes aprovados e build OK; página inicial sem sugestão e inclusão de bebida no carrinho conferidas em computador e celular, sem enviar pedidos reais.

## Edição e refrigerantes
- [x] Administrador/Caixa editam nome, contato, endereço, pagamento previsto, itens e observações na mesma comanda aberta; identificador, etapa e entregador são preservados e os pagamentos já registrados continuam protegidos.
- [x] Refrigerantes destacados nos detalhes e nas paradas do entregador; aviso de designação inclui bebidas e adição posterior cria aviso de atualização, sem repetir envios de resultado desconhecido. Recepção física no celular não testada.
- [x] Cardápio e carrinho recomendam latas de R$ 6 com preço, publicação e disponibilidade reais do PDV, sem novos produtos ou estoque paralelo.
- [x] 13 testes aprovados; edição salva e reaberta na mesma comanda temporária, endereço sincronizado em uma única entrega, estoque preservado e teste removido. Cardápio/carrinho e edição conferidos em 890 e 390 px sem erros. Publicação necessária para atualizar o site e o app.

## Lentidão do sistema
- [x] PDV verifica revisão antes de baixar novamente os 317 KB de pedidos; consultas lentas não se sobrepõem e atualizações em tempo real permanecem ativas. WhatsApp mantém dados iguais sem redesenhar a tela, carrega consultas independentes em paralelo e suspende leituras visuais quando oculto; avisos continuam ativos.
- [x] Índices de conversas recentes, comprovantes e falhas aplicados e uso confirmado pelo plano de execução, sem alterar registros ou permissões. Banco sem alertas de esgotamento; aumento de capacidade não solicitado.
- [x] 21 testes aprovados e build OK; navegação autenticada Comandas → Cozinha → WhatsApp, busca (~0,21 s) e conversas reais verificadas em 890×674 sem erros. Em 12 segundos sem mudanças, quatro consultas somente à revisão e nenhum download completo. Publicação necessária para levar as correções das telas ao sistema oficial; desempenho em todos os aparelhos não verificado.

## Novos em destaque no quadro do WhatsApp
- [x] Coluna Novos ocupando o lugar de destaque: primeira, mais larga, com título, avatar, nome, mensagem, etiquetas e botões maiores; Em atendimento vem depois, mais estreita; Já pediram, Pagos e Arquivadas seguem compactas.
- [x] Tarjas “Hoje” e “Conversas anteriores” com espaço fixo entre texto e contador para não grudarem nas colunas estreitas.
- [x] 43 testes do WhatsApp aprovados, build OK e quadro conferido com a conta autorizada em 1280×1800 e 1440×900: Novos 645 px, Em atendimento 287 px, sem sobreposição nem rolagem lateral; nenhum atendimento real alterado. Publicação necessária para atualizar as telas.

## Acertos separados ao encerrar turno
- [x] Vincular entregas ao ponto e separar manhã/noite; recebimentos já registrados permanecem no turno original mesmo após nova designação, e pendências seguem sem baixa automática.
- [x] Resumir somente o turno na saída e liberar entregas não concluídas para a loja designar novamente, sem dar baixa de pagamento ou entrega; preparo ainda em andamento preservado.
- [x] 21 testes web aprovados; teste transacional de saída/liberação/nova designação confirmou dinheiro da manhã separado e ausência de baixa automática, com todos os dados fictícios revertidos e limpeza conferida. Tela real de Jhonny e filtros de recebimentos verificados em 950×674 e 390×844, sem erros ou rolagem lateral. Publicação necessária para atualizar as telas.

## Alertas Android e conferência do cliente
- [x] Notificação nativa com som, vibração e abertura das entregas, vinculada ao aparelho; fila autorizada e envio imediato após designação, com recuperação pelo agendamento existente. Firebase validou autorização/formato sem envio real; APK v6 compilado, testado, assinado e alinhado com a mesma chave anterior.
- [x] Motoboy informa pagamento alegado pelo cliente sem dar baixa; Caixa/Admin conferem ou mantêm a receber. Fluxo real de teste executado na interface: relato manteve pendente e zero pagamentos; loja confirmou Pix, mantendo Pronto para entrega; dados fictícios removidos e limpeza confirmada.
- [x] Iniciais contrastantes no mapa real e telas em 889×674 e 390×844 verificadas, sem erros nem rolagem lateral; 14 testes web e testes/lint Android aprovados.
- [ ] Som, notificação na tela e abertura física dependem de instalar a v6, publicar as alterações e autorizar os avisos no aparelho Android; não há aparelho físico disponível para validar.

## Recebimentos manuais no Acerto
- [x] Conferência de itens, observações, saldo e forma efetivamente recebida antes da baixa; diálogo compartilhado pelo motoboy, pelo pedido em Rotas e pelo Acerto. Atualização imediata das consultas e do PDV da loja, sem concluir a entrega.
- [x] Aba Recebimentos pendentes com busca por número, cliente ou entregador, incluindo pedidos sem designação; lista oculta até a busca para a loja, pendências próprias para o motoboy. Administrador escolhe o dia, Caixa hoje e motoboy apenas pedidos próprios ativos; acessos de baixa existentes preservados.
- [x] Dezoito testes aprovados; pedido fictício de R$ 1,23 recebido em Dinheiro pela tela e confirmado pago no PDV, mantendo pronto para entrega. Conferência em 890×674 e 390×844 sem erros ou rolagem lateral; dados fictícios removidos e limpeza confirmada. Função instalada e acesso anônimo bloqueado; nenhum pagamento real alterado. Baixa física do motoboy no celular ainda não testada; publicação das telas necessária.

## Retorno Google que fica no navegador
- [x] Regra: entrar pelo Google deve devolver a conta conectada ao aplicativo, sem prender o entregador no navegador. Entrada `/auth`, compatibilidade `/login`, AccountGate, integração gerenciada, MainActivity, manifesto, LoginHandoff e cifragem lidos: usam os caminhos e limites esperados; não houve mudanças em permissões, dados ou funções do banco.
- [x] `/android-login` agora espera a restauração, verifica a conta e observa sessão tardia; tenta abrir automaticamente o aplicativo e mantém botão de retorno quando o navegador exige toque, preservando a limpeza imediata do fragmento nativo.
- [x] Seis testes aprovados; conta real reconhecida no navegador e restaurada no contexto Android simulado, com fragmento limpo. Usuário confirmou v4 instalada. Abertura física e passagem real pelo Google dependem de teste no celular.
- [x] Publicação autorizada solicitada para o endereço oficial; agendamento confirmado, conclusão ainda não verificada.

## Acertos sob busca
- [x] Ocultar acertos da equipe até buscar e selecionar um entregador; limpar, ocultar e trocar o dia recolhem o resumo, sem mudar pagamentos ou permissões.
- [x] Organizar dinheiro, maquininha/Pix, pagos pela loja e pendências, com pedidos recolhidos por categoria; manter o resumo próprio do entregador.
- [x] Seis testes aprovados e consulta real autenticada verificada em 890×674 e 390×844: busca de Daniel, seleção, ocultação e limpeza; sem erros, rolagem lateral ou alteração de pagamentos.

## Disponibilidade e prestação de contas do motoboy
- [x] Ocultar entregadores indisponíveis e quem está voltando à base das listas operacionais e do cadastro, com botão explícito para revelá-los e alterar a disponibilidade; novas designações já eram protegidas.
- [x] Destacar o dinheiro a repassar e organizar maquininha, pagos antes da saída, pagos na loja, pendências e comprovantes em seções com totais e quantidades.
- [x] Verificar as regras e a interface no computador e no celular sem alterar pagamentos ou entregas reais; 579 testes e typecheck aprovados, sem erros ou rolagem lateral.

## Exclusão solicitada do entregador Mateus
- [x] Encerrar o turno aberto às 23:53 com autorização explícita e excluir definitivamente Mateus, 4 pedidos, 4 entregas e 4 mensagens vinculadas pela tela; cadastro, entregas e turnos confirmados ausentes no banco, com 4 proteções contra restauração por terminais antigos.

## Aplicativo profissional e login Google
- [x] Retorno Google implementado com sessão cifrada para chave efêmera do aparelho, estado de uso único e validade de cinco minutos, sem ponte JavaScript; Google continua no navegador seguro e botão Voltar ao aplicativo retoma o APK.
- [x] Organizar Entregas, Ponto e GPS e Meu acerto em navegação fixa, preservando estado; cartão de entrega simplificado e carga oculta à noite.
- [x] APK v4 (1.3.0) assinado e alinhado, mesma assinatura v3 confirmada; compilação, testes Android e lint aprovados. 605 testes web aprovados; restauração de sessão temporária real, entrada, saída e navegação verificadas no navegador com identificação Android. Dados temporários removidos; publicação autorizada será solicitada nesta entrega.
- [ ] Login Google e instalação físicos dependem de aparelho Android real.

## Rotas noturnas e disponibilidade pelo ponto
- [x] Ocultar cargas e contadores de marmitas à noite e designar lanches sem carga; preservar estoque compatível para pedidos que realmente contêm marmitas.
- [x] Vincular disponibilidade à entrada/saída do ponto; projeções, mapa e designação protegidos contra disponibilidade antiga sem turno aberto.
- [x] 603 testes aprovados; Rotas conferida com conta autorizada em computador/celular no horário noturno simulado. Entrada, saída, remoção de posição e bloqueio de nova designação validados no banco em transação revertida, sem pedidos reais. Publicação necessária para atualizar as telas; GPS físico não testado.

## Aplicativo e localização dos entregadores
- [x] GPS Android em segundo plano durante turno aberto: serviço visível, autorização e vínculo criptografado por código de uso único; entrada, leitura da posição, desativação e saída verificadas com conta temporária, sem pedidos reais.
- [x] Gerar APK v3 assinado (1.2.0), verificar assinatura v2/v3, alinhamento, pacote/permissões, testes Android e entregar APK e instruções em Files. Nova assinatura exige reinstalação; assinatura preservada somente em metadados privados.
- [ ] Publicação autorizada solicitada; conferir a disponibilidade do novo vínculo GPS no endereço oficial, que ainda retornou a versão antiga na primeira conferência.
- [ ] Validar instalação, GPS físico com tela bloqueada e comportamento da bateria: depende de aparelho Android real, indisponível neste ambiente.
- [x] Retorno Google implementado na v4 com chave efêmera/cifra e sessão restaurada na tela; instalação e Google real em aparelho Android ainda pendentes.
- [x] Tornar posição e situação de GPS mais claras; solicitar permissão fora do mapa e retomar compartilhamento autorizado durante turno aberto, respeitando desativação.
- [x] Configurar Firebase: conexão de envio autorizada e verificação sem entrega aprovada; arquivo Android conferido com o pacote correto e integrado ao Gradle com Firebase Messaging.
- [ ] Notificar o entregador fora do aplicativo: configuração Firebase pronta; integração nativa de permissão/som, vínculo autenticado do aparelho e disparos por evento precisam integrar a próxima versão Android. Instalação e teste exigem aparelho real; APKs atuais não foram atualizados.
- [x] Verificar comportamento suportado: testes de permissão e desativação aprovados; mapa Google e GPS em aparelho real não verificáveis neste ambiente. Login e notificação dependem da atualização nativa.

## Ajustes de valores e acerto dos entregadores
- [x] Desconto e acréscimo no Caixa, com total validado, auditoria e pagamento atômico; comandas já pagas protegidas.
- [x] Resumo diário por entregador separando dinheiro a repassar, maquininha, pagos antes da saída e pendentes, com leitura protegida da equipe e do próprio entregador.
- [x] Exclusão definitiva de clientes, entregadores e atendentes, com prévia, confirmação explícita, proteção de administradores e bloqueio de operações em andamento; cliente fictício excluído pela tela, nenhum cadastro real apagado.
- [x] Testar cálculos, permissões e telas: 575 testes gerais e 39 focados aprovados; transações temporárias revertidas, acerto desktop/celular sem overflow, exclusão temporária confirmada na interface e no banco. Nenhuma venda real alterada.

## Desativar e excluir entregadores
- [x] Permitir desativar/reativar entregadores e ocultá-los das novas designações sem apagar o histórico.
- [x] Oferecer exclusão com confirmação, mantendo nome, entregas, turnos e relatórios antigos; proteger entregas, turno e carga ainda em andamento.
- [x] Validar permissões, regras do banco e interface sem excluir entregadores reais; 562 testes e typecheck aprovados, transação temporária revertida e confirmações canceladas na tela real.

## Edição completa de comandas abertas
- [x] Permitir a Administrador e Caixa adicionar/remover produtos, alterar quantidades e editar observações gerais e por item em comandas abertas e não pagas.
- [x] Salvar itens, preços e estoque em uma transação, recalcular serviço e sincronizar Delivery e reservas do entregador sem alterar pagamentos.
- [x] 555 testes e typecheck aprovados; edição da comanda #64 validada no banco em transação revertida e janela conferida em 1280/890 sem salvar alterações reais.

## Correção do ponto após designar o motoboy
- [x] Exibir “Corrigir ponto no mapa” nas entregas ativas de cada motoboy e permitir salvar o novo ponto sem mudar entregador, rota, pagamento ou estoque.
- [x] Liberar no servidor e no banco somente entregas prontas ou em rota; concluídas e canceladas permanecem protegidas.
- [x] Testar a regra e conferir o fluxo sem alterar endereços reais: 24 testes e typecheck aprovados, pedido #58 aberto e ajustado sem salvar; gravação no banco validada em transação revertida.

## Saudação não segue a abertura do roteiro
- [x] Reproduzir o atendimento informado e corrigir conversas antigas sem data de início para reconhecer saudações combinadas como “Oi bom dia”.
- [x] Enviar a abertura com o link somente uma vez, sem reiniciar pedidos com dados já preenchidos nem repetir a coleta genérica; saudações não são mais aceitas como nome.
- [x] Atendimento afetado confirmado: abertura entregue uma vez e comanda #40 aceita como DG, com duas marmitas e R$ 39,80, sem duplicar pedido ou alterar pagamento.
- [x] Função do banco validada em transação revertida; 513 testes e typecheck aprovados.

## Novo atendimento sem resposta do robô
- [x] Retomar somente a conversa identificada pelo responsável como novo atendimento, preservando as demais pausas humanas.
- [x] Iniciar a abertura única com o link para a mensagem mais recente; envio real confirmado como enviado, uma única vez, e lembrete de três minutos agendado.
- [x] Quando o cliente preferir pedir por aqui ou começar a enviar seus dados, seguir o roteiro manual de coleta sem repetir a abertura nem exigir o link.
- [x] Testar as frases de escolha e a coleta dos dados; 503 testes e typecheck aprovados, sem criar pedidos durante os testes.

## Primeiro atendimento e lembrete de três minutos
- [x] Substituir a abertura do almoço pela mensagem única com o link Marmita do Dia, sem reiniciar quando o cliente apenas voltar a chamar.
- [x] Reiniciar somente em novo atendimento após finalização; cancelar lembrete após resposta, pedido pelo link ou atendimento humano.
- [x] Impedir envios antigos pendentes e validar textos, atraso de três minutos e duplicidade sem enviar mensagens reais.
- [x] Após o resumo, enviar “É só responder SIM...” após dois minutos sem confirmação; cancelar após resposta, correção, pedido criado ou atendimento humano.
- [x] Campo de início por atendimento validado no banco em transação revertida; 498 testes, typecheck e build aprovados, sem envio real.

## Distrito na impressão Delivery
- [x] Mostrar o distrito oficial do bairro no cupom Delivery para facilitar a organização das entregas, sem alterar endereço, pagamentos ou demais tipos de pedido.
- [x] Aplicar também ao ticket individual e à folha de rota; bairros desconhecidos mostram “Distrito: A confirmar”, sem consultar mapas.
- [x] Testes dos três formatos e das larguras de 28/42 colunas aprovados; impressora física não acionada.

## Baixa de comprovantes sem vínculo
- [x] Permitir baixa individual e em lote de todos os comprovantes como Pix, inclusive arquivos não reconhecidos e sem pedido vinculado.
- [x] Comprovantes sem pedido ficam apenas confirmados, sem alterar vendas ou comandas; vinculados preservam o lançamento normal, auditoria e proteção contra duplicidade, sem impressão.
- [x] Trinta testes focados e typecheck aprovados; caso misto validado no banco em transação revertida e tela verificada com três arquivos fictícios, sem pagamentos reais.

## Marmitas somente no horário do almoço
- [x] Ocultar categoria, atalho e destaque Marmita do Dia em `/cardapio` fora das 09h às 14h, sem alterar os demais produtos.
- [x] 20 testes focados e typecheck aprovados; página real da noite conferida sem os três elementos de marmita e com as demais categorias preservadas.

## Entregas por motoboy e distritos oficiais
- [x] Mostrar as entregas atuais separadas por motoboy, com cliente, pedido, bairro e distrito.
- [x] Agrupar as saídas prontas pelos distritos oficiais já cadastrados e permitir selecionar o distrito inteiro ou bairros próximos.
- [x] Designar diretamente ao motoboy sem exigir nome, origem ou montagem manual de rota, preservando o recebimento no aplicativo e o estoque móvel.
- [x] 479 testes e typecheck aprovados; tela real conferida com distritos Juca Rosa/Arnaldão e entregas por motoboy. Designação de duas entregas testada com salvamento interceptado, sem formulário de rota e sem alterar dados reais.

## Estoque esgotado no cardápio público
- [x] Mostrar “Indisponível” em `/cardapio` e `/marmita-do-dia` quando o modo esgotado estiver ativo, impedindo novos pedidos na tela e no banco.
- [x] 474 testes e typecheck aprovados; páginas reais verificadas sem botões de adicionar e envio fictício recusado pelo banco, sem criar pedidos ou alterar o modo atualmente ativo.

## Correção no mapa e designação por bairro
- [x] Permitir ao Administrador/Caixa corrigir manualmente o ponto da entrega no mapa e salvar no endereço existente, sem nova consulta ao Google.
- [x] Agrupar saídas prontas pelo bairro informado, permitir selecionar o grupo inteiro e designar as entregas compatíveis em uma única revisão.
- [x] Simplificar a escolha do motoboy; 43 testes e typecheck aprovados, tela real conferida sem salvar pontos, designar entregas ou alterar pagamentos/estoque. Interação manual no mapa continua sujeita à validação no domínio autorizado.

## Organização das novidades e do histórico no WhatsApp
- [x] Lista de conversas sempre com as mais recentes primeiro; “Hoje” destacada no topo e “Conversas anteriores” em seção separada abaixo.
- [x] Sete testes focados e typecheck passaram; ordem e separador verificados visualmente com duas conversas fictícias, sem alterar atendimentos reais.

## Pedido manual pelo WhatsApp ao lado da conversa
- [x] Manter a pausa imediata do robô ao assumir e exibir nome do perfil e estado da automação na montagem.
- [x] Mostrar a conversa ao lado do pedido para Administrador e Caixa, com cópia do nome e das mensagens, sem preenchimento automático; acima do pedido em telas menores e recolhível.
- [x] Oito testes focados e typecheck passaram; fluxo visual verificado em 1280 e 890 pixels com conversa fictícia, sem criar pedidos, assumir atendimentos ou enviar mensagens reais.

## Limpeza para nova operação
- [x] Apagar 917 pedidos do histórico completo, 450 entregas e 7 rotas, mantendo produtos, clientes, equipe e configurações.
- [x] Remover 300 comprovantes e solicitações/vínculos antigos, reiniciar a numeração em 1 e conferir painéis zerados; 59 produtos, 1.137 clientes, 2 entregadores e 718 conversas preservados. Proteção do histórico reativada.

## Ultrabrasa Entregas 2.0 — documento enviado
- [x] Diagnosticar e reutilizar cargas, reservas, rotas, mapa, aplicativo e permissões existentes sem alterar os demais módulos.
- [x] Completar estoque móvel com tipo de marmita, cargas/reposições, devoluções, perdas justificadas, retorno e histórico.
- [x] Garantir reserva, cancelamento, transferência e entrega atômicos, inclusive bloqueio da segunda disputa pela última marmita.
- [x] Melhorar recomendação de entregadores e painel com disponibilidade, pendências e retorno à base, mantendo confirmação humana; tempo real por vias somente sob clique.
- [x] Completar aplicativo com disponibilidade, chegada, recebimento manual e escolha da próxima parada, preservando pagamento e baixa manual.
- [x] Acrescentar relatórios operacionais por período e horário configurável, sem liberar valores financeiros ao Caixa.
- [x] Validar no banco em transações revertidas carga de 15, reserva, cancelamento, transferência, última marmita, entrega, devolução, nova carga, Pix e relatórios. Painel e celular verificados sem dados reais; acessos temporários removidos.
- [ ] Validar GPS, instalação e fluxo em aparelho Android real e executar chamadas Google por vias no domínio autorizado; não houve substituição ou nova publicação do APK nem chamadas pagas de teste.

## Caixa nas rotas e marmitas prontas para entrega
- [x] Dar ao Caixa o mesmo acesso operacional do Administrador ao mapa, equipe, designação e gestão de Rotas, sem liberar relatórios financeiros.
- [x] Fazer pedidos exclusivamente de marmitas entrarem prontos para entrega em todos os canais; pedidos mistos continuam na cozinha.
- [x] Oferecer “Receber” ao montar Delivery: registrar um único pagamento e deixar o pedido pago e pronto para designar entregador, sem concluir a entrega.
- [x] 442 testes aprovados; regras verificadas no banco em transação revertida e painel do Caixa conferido no navegador sem vendas, pagamentos ou designações reais. Mapa Google ao vivo permanece sujeito à validação no domínio autorizado.

## Lembrete cinco minutos após o cardápio
- [x] Agendar um único lembrete cinco minutos depois do envio automático do cardápio, usando o texto confirmado pelo responsável.
- [x] Cancelar o lembrete se o cliente responder, a conversa for assumida, o robô for desligado ou o pedido já estiver confirmado.
- [x] Seis testes do lembrete e 48 testes do atendimento aprovados; agendador ativo, sem pedidos ou mensagens reais de teste.

## Comandas não devem repetir pedidos em rota
- [x] Etapa `entrega` removida de Comandas, Receber, preparação do Atendente e do contador de comandas; aba Em entrega retirada do Caixa sem mudar pagamento, baixa ou histórico.
- [x] Pedidos permanecem em Rotas como Saiu para entrega; resumo de Rotas corrigido para não quebrar quando o Caixa não pode ver pagamentos concluídos e consulta administrativa de GPS/ponto bloqueada no Caixa.
- [x] Trinta e quatro testes e typecheck aprovados. Administrador e Caixa verificados no navegador: #917/#918 fora das comandas e presentes em “Saídas · Mateus”; nenhum pedido real alterado e acessos temporários removidos.

## Saída designada ao Mateus não chega ao aplicativo
- [x] Causa corrigida: a saída rápida guardava o entregador sem criar rota, enquanto o aplicativo e a montagem dependiam do vínculo de rota.
- [x] Saída com entregador agora cria uma rota ou acrescenta a parada à rota atual dele; seleção antiga não deixa mais “Montar rota” sem resposta.
- [x] Entregas reais #918 Lorena e #917 Maurilando recuperadas na rota “Saídas · Mateus”, posições 1 e 2, ainda Em rota e sem alterar pagamentos ou conclusão.
- [x] Vinte testes aprovados, typecheck e build OK; nova saída e leitura do Mateus validadas no banco em transação revertida, sem resíduos. Aplicativo móvel real conferido com as duas paradas e dados do #917, sem erros nem concluir entregas.

## Rotas atuais e motoboys no mapa
- [x] Limpar somente a tela operacional: exibir apenas rotas com saídas atuais da cozinha, mantendo concluídas no Histórico e preservando vendas, pagamentos e registros.
- [x] Abrir o mapa operacional por padrão, mostrar base, motoboys com ícone de moto, situação do GPS e entregas prontas/em rota com legenda e foco simples.
- [x] Manter posições reais atualizadas automaticamente, sem inventar localização nem consultar rotas do Google em segundo plano; endereços são localizados somente sob clique.
- [x] 56 testes aprovados e tela verificada em 1280×1800 e 390×844: seis rotas concluídas fora da operação, 14 saídas atuais preservadas, controle do mapa funcional e sem overflow; nenhum dado real alterado.
- [ ] Validar o mapa Google ao vivo em um domínio autorizado; essa renderização não é suportada no ambiente de desenvolvimento.

## Robô sem bloqueio por moeda
- [x] Remover a pausa automática pelo erro 131042 e limpar somente esse bloqueio atual, mantendo o robô ativado.
- [x] Preservar pedidos, atendimentos humanos, estoque e mensagens antigas sem reenvio retroativo; uma conversa recente afetada foi liberada.
- [x] 192 testes aprovados, proteção do banco verificada contra nova pausa e tela conferida com “Robô ligado”, sem aviso de moeda ou erros; nenhum envio real de teste.

## Robô não monta pedidos e comanda não permanece aberta
- [x] Causas identificadas: o bloqueio da moeda interrompia também a interpretação; o pedido Delivery #900 foi finalizado como venda direta paga no lançamento.
- [x] O robô monta o rascunho durante bloqueio técnico, mas não confirma pedido enquanto o resumo não for enviado; reativação preserva interpretações e resumos novos e cancela textos antigos.
- [x] Venda direta fica limitada a Balcão, Mesa e Retirada no Administrador, Caixa e banco. #900 restaurado para Cozinha/Aguardando preparo, com Pix de R$ 25,90 e histórico preservados.
- [x] 213 testes aprovados; regras do banco verificadas em transação revertida. Tela real confirmou ausência de venda direta Delivery e #900 na cozinha, sem criar pedidos ou enviar mensagens.
- [x] Nenhuma configuração externa de moeda foi alterada; por decisão do responsável, essa recusa não pausa mais o robô.

## Robô não responde após ativação
- [x] Causa identificada: envios automáticos aceitos e depois recusados pelo WhatsApp com erro 131042, pois a moeda da conta comercial não está configurada; conexão e agendamento estão ativos.
- [x] Detectar essa recusa, mostrar “Envio bloqueado” e o motivo no controle; ativar limpa o bloqueio, preserva interpretações novas e cancela respostas antigas já montadas.
- [x] 190 testes de WhatsApp aprovados; função autorizada testada em transação revertida com interpretação nova pendente e texto antigo cancelado. Painel verificado com o responsável em 1280×1800, sem erros, cliques de ativação ou mensagens reais de teste.
- [x] O responsável optou por não alterar a moeda; nenhuma cobrança ou configuração externa foi feita e o bloqueio automático foi removido.

## Aplicativo do entregador com fluxo de corridas
- [x] Destacar o pedido designado e a próxima parada, com sequência visual de todos os destinos.
- [x] Manter Iniciar rota, navegação, contato, problema e baixa manual usando as permissões e gravações atuais.
- [x] Oferecer mapa, GPS e carga sob comando, sem consultas automáticas adicionais nem alterar pagamentos.
- [x] 23 testes aprovados; fluxo móvel simulado em 390×844 com início, conclusão da primeira parada e avanço automático para a seguinte, sem dados reais, erros, overflow ou chamadas ao Google Maps. Ponto compacto após a entrada; acesso temporário removido.

## Pedido manual facilitado no WhatsApp
- [x] Reconhecer por regras somente nome, endereço, referência e pagamento enviados pelo cliente, usando a correção mais recente e o perfil como alternativa segura.
- [x] Mostrar um resumo editável na conversa manual e preencher o pedido no PDV sem criar ou enviar automaticamente.
- [x] Integrar Administrador e Caixa preservando carrinho, estoque, aceite, pagamentos e dados existentes.
- [x] 27 testes aprovados; fluxo do administrador verificado com conversa real no histórico, sem salvar pedido nem enviar mensagem. Nome, rua, número, bairro e pagamento preenchidos corretamente; build OK.

## APK Android com atualização pelo site oficial
- [x] Apresentar o aplicativo como “Ultraconnect Entregas”, voltado ao ponto, GPS e rotas dos motoboys.
- [x] Apontar o aplicativo para o domínio oficial, preservando o endereço publicado como alternativa segura.
- [x] Permitir GPS somente após autorização do entregador, sem ponte JavaScript, banco separado ou tráfego sem HTTPS.
- [x] Gerar um APK instalável e verificar assinatura, pacote, versão, permissões e endereço incorporado.
- [x] Entregar o APK em Files; compilação e análise nativa aprovadas, mas instalação, login e GPS no aparelho real não foram verificados neste ambiente.

## Ponto atual e rotas mais práticas
- [x] Mostrar somente o turno atual, sem os horários fixos nem o cartão do outro turno.
- [x] Exibir “Bater ponto” apenas antes da entrada e substituí-lo pelo horário real registrado.
- [x] Manter “Registrar saída” disponível durante o turno aberto e ocultar os botões depois da conclusão.
- [x] Organizar o ponto em um único cartão compacto, preservando rotas, entregas, estoque, GPS e pagamentos.
- [x] Treze testes aprovados e três estados verificados em 890×674 e 390×844, sem rolagem horizontal, erros de execução ou ponto real.

## Entrega disponível e motoboy mais próximo
- [x] Mostrar entregas prontas e sem rota no mapa, com seleção destacada e orientação em três passos.
- [x] Ao escolher uma entrega, ordenar motoboys pela distância real em linha reta do GPS e destacar o mais próximo; GPS desatualizado não é recomendado.
- [x] Designar o pedido selecionado diretamente para o motoboy escolhido, mantendo estoque e revisão da rota.
- [x] Permitir localizar endereços sem coordenadas somente sob comando, sem inventar posições nem gerar consultas automáticas.
- [x] 29 testes aprovados, incluindo proximidade e designação; busca e apresentação verificadas em desktop e celular, sem overflow ou erros de console.
- [ ] Validar geocodificação e mapa Google ao vivo em um domínio autorizado; essas chamadas não foram executadas no ambiente de desenvolvimento.

## Mapa operacional e estoque dos motoboys
- [x] Mostrar base, motoboys e entregas em um mapa mais legível, com foco por pessoa e controles simples de enquadramento.
- [x] Registrar a carga de marmitas de cada saída e mostrar quantas estão com o entregador, reservadas e disponíveis para novas entregas.
- [x] Facilitar selecionar um motoboy e designar entregas prontas, validando a quantidade disponível no banco.
- [x] Baixar o estoque automaticamente ao concluir cada entrega, sem alterar vendas ou pagamentos e sem duplicar baixas.
- [x] 26 testes aprovados; gravação de carga e bloqueio de designação verificados na tela, baixa 12→10 e deduplicação testadas em transação revertida. Sem overflow móvel ou erros de console; dados temporários removidos.
- [ ] Validar o mapa Google ao vivo em um domínio autorizado; essa verificação não é suportada no ambiente de desenvolvimento.

## Rotas limpas e fáceis de operar
- [x] Visual moderno de aplicativo de mobilidade, prático no celular e no PDV, mantendo as ações existentes.
- [x] Consumo levantado: chaves próprias do Google, sem IA/imagens novas, mapa fechado por padrão e trajeto somente sob comando; verificações de avisos ocultos não são feitas em Rotas.
- [x] Rotas em andamento e concluídas separadas, com cartões, busca, ações principais e mapa/equipe recolhíveis.
- [x] Designação, início, navegação, impressão, problemas e baixa manual preservados, sem alterar pagamentos.
- [x] Nenhuma rota aberta encontrada; cinco rotas concluídas preservadas no histórico e vendas/pagamentos intactos.
- [x] Regras testadas e fluxo visual verificado em 1280×1800, 890×674 e 390×844, sem overflow, erros de console ou chamadas ao Google ao abrir.

## Ponto e mapa em tempo real dos entregadores
- [x] Entrada e saída logo após o login, turnos 11:00–14:00 e 18:00–22:00 e R$ 60 por turno; fluxo móvel verificado com conta temporária.
- [x] Histórico administrativo por entregador, com horários reais e total de turnos/valores; tela verificada em 890×674.
- [x] Mapa administrativo com base confirmada, posições reais protegidas por permissão e designação de entregas para revisão, sem salvar rotas de teste.
- [x] Tela móvel do entregador com trajeto sob comando, cliente, itens/quantidades, endereço, pagamento e observações; dados existentes preservados.
- [x] Google conectado e cálculo limitado à atribuição/consulta explícita; 392 testes aprovados, build OK e dados temporários removidos.
- [x] Chaves próprias do Google Maps conectadas para o domínio personalizado; trajetos usam a credencial própria do servidor.
- [ ] Validar o mapa publicado em um domínio autorizado; o teste ao vivo do Google não é suportado no ambiente de desenvolvimento. GPS em segundo plano não é garantido pelo navegador.

## Modo de estoque esgotado no WhatsApp
- [x] Botão “Estoque esgotado” junto ao controle do robô, autorizado para Administrador e Caixa e com estado persistido no banco.
- [x] Aviso exato enviado uma vez a quem chamar durante o modo, inclusive anexos; sem campanha, sem novos pedidos e sem interromper confirmações/pagamentos já aceitos.
- [x] “Ativar robô” encerra o modo e restaura o roteiro; mensagens antigas são bloqueadas também na troca de modo. 175 testes aprovados, build OK e tela verificada em 889×674 sem ativar o aviso real; publicação solicitada.

## Pix automático após finalizar o pedido
- [x] Causa confirmada nos pedidos #868 e #871: comprovantes antigos e desvinculados do mesmo telefone cancelavam a chave Pix do pedido novo.
- [x] Verificação de comprovante limitada ao pedido aceito; confirmação e atendimento humano continuam preservados, sem reenvio retroativo.
- [x] 169 testes de WhatsApp aprovados e build OK; publicação solicitada. Envio real ficará para o próximo pedido Pix, sem criar cobrança de teste.

## Integração com UltraBrasa Entregas
- [x] Contrato bidirecional confirmado: pedidos Delivery enviados com identificador estável; retorno valida evento, revisão e assinatura sem alterar pagamentos.
- [x] Segredos de envio e retorno salvos com segurança no PDV; assinatura Lovable verificada por testes automatizados.
- [x] URL `https://ultraconnectbrasa.com.br/api/public/entregas/retorno` publicada e resposta `health_ok` confirmada.
- [x] Fila automática criada sem histórico pendente e agendamento ativo a cada minuto; 13 testes e tipagem aprovados, sem entregas reais enviadas.
- [ ] Na outra conta, copiar os dois segredos, salvar, testar o retorno e publicar/ativar os endpoints; `/api/public/pdv/health` ainda retorna HTML do site.
- [ ] Verificar um envio e um retorno reais depois que a outra conta estiver ativa; nenhum pedido real foi criado para teste.

## Valores completos na Epson
- [x] Manter papel de 80 mm, margem direita de 6 mm e conteúdo de 42 colunas para evitar corte dos valores.
- [x] Dezessete testes aprovados, incluindo total fictício de R$ 19,90 completo nos modos driver e direto; impressora física não acionada.

## Largura real de 80 mm na Epson
- [x] Usar 48 colunas no conteúdo e 576 pontos no modo direto da Epson, mantendo 28 colunas/384 pontos na impressora de 58 mm.
- [x] Dezessete testes aprovados, incluindo comanda fictícia completa e os dois modos, sem acionar a impressora física.

## Seleção funcional da Epson física
- [x] Separar a impressora física da conexão QZ Tray e deixar a Epson selecionada explicitamente.
- [x] Impedir substituição silenciosa por PDF/outra impressora e usar rasterização compatível com o driver Epson de 80 mm.
- [x] Treze testes aprovados; seleção, impressão fictícia e persistência após recarregar verificadas no Caixa em 890×674, sem acionar a impressora física.

## Conexão com o QZ Tray
- [x] Repetir a conexão quando o QZ Tray estiver iniciando e explicar como abri-lo no Windows.
- [x] Testar a falha e a nova tentativa sem acionar a impressora física; causa confirmada: QZ Tray instalado, mas fechado. Dez testes aprovados.

## Epson TM-T20 via USB
- [x] Adicionar seleção do modelo Epson TM-T20 de 80 mm e identificar o nome instalado no Windows.
- [x] Priorizar a Epson na busca automática, configurar papel de 80 mm e validar a tela sem imprimir fisicamente; 18 testes aprovados e seleção fictícia confirmada em 890×674.

## Venda direta paga no caixa
- [x] Adicionar “Receber” para pedidos novos de Balcão, Mesa ou Retirada: quitar, finalizar e imprimir no caixa sem enviar à Cozinha.
- [x] Manter “Receber e enviar à cozinha” inalterado e validar as gravações sem movimentar vendas reais; 16 testes aprovados.
- [x] Baixas individuais e em lote de pedidos já abertos pelo Caixa imprimem no caixa sem enviar à Cozinha; fluxo individual verificado em 890×674 com duas impressões fictícias e nenhuma mudança indevida de etapa.

## Recebimento imediato no caixa e na Cozinha
- [x] Ao dar baixa em um pedido em preparo pela Cozinha, registrar o pagamento e movê-lo automaticamente para Pronto na mesma gravação; baixa no caixa preserva a etapa. Testado na tela em 890×674 sem movimentar dados reais.
- [x] Manter envio sem pagamento e adicionar “Receber e enviar”, com forma de pagamento, gravação única e impressão automática.
- [x] Testar as regras e o fluxo sem movimentar vendas ou pagamentos reais: 12 testes aprovados e fluxo verificado em 1280×1800 e 890×674; impressora física não acionada.

## Edição e nome correto nos pedidos do robô
- [x] Permitir adicionar produtos do PDV na edição antes do envio à cozinha, recalculando preços e totais no servidor.
- [x] Perguntar o nome quando estiver ausente e usar o nome válido do WhatsApp como alternativa, sem gerar nomes aleatórios; frases de entrega e respostas curtas são bloqueadas também no banco.
- [x] Testar as regras e verificar a edição fictícia sem aceitar pedidos reais: 88 testes aprovados, tipagem verificada e nenhum pedido real aguardando aceite.
- [x] Deixar “Adicionar produto” destacado, sempre clicável e visível no início da edição; inclusão verificada em 890×674 com dois itens fictícios, sem salvar pedido real.

## Impressão automática ao enviar à cozinha
- [x] Aceites do WhatsApp no painel e nas notificações do Administrador/Caixa buscam a comanda real e imprimem automaticamente na impressora da cozinha selecionada.
- [x] Impressão usa a fila deduplicada, respeita a opção de impressão automática e não desfaz o pedido se a impressora falhar; 14 testes e tipagem aprovados, sem imprimir fisicamente.

## Robô ativo e Pix após a confirmação
- [x] Robô ativado com conexão normal; botão de ligar/desligar testado no painel e estado confirmado após atualizar a página.
- [x] Após a confirmação com saída às 11h e prazo de 30 a 45 minutos, pedidos Pix recebem a mensagem completa combinada; cartão e dinheiro não recebem essa mensagem e a baixa continua manual.
- [x] Edição antes do aceite preserva a forma de pagamento; pedidos com campos apagados são reconhecidos pelo resumo confirmado, sem reenvio retroativo.
- [x] 160 testes de WhatsApp aprovados e tipagem verificada; envio em uma conversa real não foi executado.

## Nome do perfil como alternativa segura
- [x] “Ok Tbem”, saudações e agradecimentos não são mais aceitos como nome no roteiro nem na confirmação do banco.
- [x] Nome válido do perfil usado somente quando o nome está ausente/inválido; nome válido digitado pelo cliente tem prioridade.
- [x] Pedido #813 corrigido para Lurdes no PDV, cliente e entrega; 70 testes aprovados, incluindo fluxo com e sem perfil válido.

## Nome e referência no atendimento da Núbia
- [x] Reproduzida a sequência real: nome completo aceito antes dos demais dados; referência não substitui nome nem rua.
- [x] “Núbia Dantas Ramos”, Rua do Oeste, 30 e referência da Praça Dr. Gusmão separados; validação do banco reforçada.
- [x] Pedido real #814 corrigido no PDV e na entrega, sem alterar pagamento, total ou cozinha; 60 testes aprovados.

## Botão global do robô para Administrador e Caixa
- [x] Ação autorizada liga/desliga o robô e cancela respostas automáticas pendentes ao desligar.
- [x] Estado real e botão visíveis no WhatsApp dos dois perfis; demais configurações continuam restritas ao Administrador.
- [x] Desligar/recarregar/religar verificado com Administrador e Caixa; robô ligado ao final e acesso temporário removido.

## Reativar o robô e corrigir falhas atuais
- [x] Configuração, conexão, fila, conversas pausadas e erros atuais verificados; nenhum envio pendente.
- [x] Correções recentes publicadas; 17 avisos antigos encerrados sem reenvio, preservando atendimentos humanos e pedidos.
- [x] Robô ativado e conexão confirmada normal; 89 testes de atendimento aprovados, sem criar pedidos ou enviar mensagens reais.

## Marmita do Dia pública integrada ao PDV
- [x] Página mobile com conteúdo real da oferta, preço do PDV, estoque e checkout existente, com acesso pelo cardápio atual.
- [x] Editor administrativo da oferta usando o produto Marmita completa, sem cadastro ou estoque paralelos.
- [x] Validação de oferta, estoque, entrega grátis em Eunápolis, origem pública e pagamento pendente no banco; estoque ilimitado atual preservado.
- [x] 287 testes aprovados e página/checkout verificados em celular e computador sem criar pedido real; editor não testado com conta administradora. Página publicada e endereço público verificado.

## Janela da marmita no cardápio digital
- [x] Marmitas disponíveis das 09:00 às 14:00, com bloqueio antes das 09:00 na compra e aviso na tela.
- [x] 12 testes do cardápio aprovados, 283 no total, build OK e tela pública conferida às 09:07 com marmitas adicionáveis; compra antes das 09:00 não foi executada em pedido real.

## Endereços e nomes no atendimento automático
- [x] Impedir que nome, rua, número e bairro sejam trocados ou adivinhados em sequências de mensagens.
- [x] Bloquear resumo e solicitação ao PDV quando nome ou endereço estiverem ambíguos, inclusive na validação do banco.
- [x] Testar os erros reais do período de alta demanda sem criar pedidos ou enviar mensagens: 145 testes aprovados, tipagem e build verificados; conversa real no WhatsApp não testada.

## Horários do cardápio digital
- [x] Incluir espetinhos no horário dos hambúrgueres: pedidos às 17h e preparo às 18h, com validação na compra; 11 testes aprovados e navegador verificado às 16h59 e 17h sem criar pedido real. Publicação da tela pendente.
- [x] Indisponibilizar marmitas às 14h e liberar hambúrgueres/acompanhamentos às 17h, com aviso de preparo às 18h.
- [x] Validar horários na compra; 10 testes aprovados e navegador verificado às 13h59, 14h, 16h59 e 17h, com carrinho aberto sem criar pedido real. Roteiro do WhatsApp preservado; publicação pendente para atualizar a tela pública.

## Comprovantes sem leitura automática
- [x] Remover análise por IA e reanálise, preservando arquivos privados e vínculo ao pedido.
- [x] Manter resumo do pedido e baixa exclusivamente manual; 51 testes aprovados e registro manual de anexo verificado na conta autorizada. Sem comandas pendentes para testar baixa real; publicação necessária para aplicar ao WhatsApp em produção.

## Saída para entrega em lote
- [x] Adicionar saída de todos os Delivery prontos em uma gravação, preservando pagamentos e avisos únicos; botão compartilhado na cozinha e caixa.
- [x] Oito testes aprovados e confirmação da cozinha verificada em 890×674; 17 pedidos reais preservados. Execução efetiva do lote não verificada para não despachar clientes reais.

## Ordem de chegada das conversas
- [x] Priorizar clientes aguardando resposta em ordem de chegada, sem usar respostas do robô como chegada.
- [x] Adicionar filtro de espera, posição na coluna, opção de recentes e acesso ao próximo cliente.
- [x] Cinco testes aprovados; ordenação, filtro e abertura do próximo cliente verificados na conta autorizada em 1280×1800 e 890×674, sem enviar mensagens reais; conversa disponível sem mensagens no período.

## WhatsApp em kanban funcional
- [x] Reorganizar o quadro de hoje com busca, colunas legíveis e ações rápidas.
- [x] Abrir a conversa em painel sobre o quadro, preservando pedidos, notas e comprovantes.
- [x] Permitir mover conversas para atendimento ou arquivo sem alterar pedidos e pagamentos.
- [x] Verificar no navegador em computador e celular; busca, conversa, detalhes e eventos de arrastar testados sem alterar atendimentos reais.

## Confirmação por qualquer interação
- [x] Após o resumo, aceitar texto, emoji ou anexo como confirmação do pedido apresentado, sem exigir “sim”.
- [x] Testar interação de texto e anexo e ausência de confirmação antes do resumo: 242 testes aprovados, sem pedidos reais.
- [ ] Verificar a confirmação por anexo em uma conversa real após a publicação.

## Roteiro geral do atendimento automático
- [x] Aplicar horários, textos, respostas frequentes, sequências com 3 segundos e interrupção por nova resposta.
- [x] Testar cenários fictícios das 08h, 11h, pagamentos, anexos, noite, encerramento e transferência humana, sem criar pedidos reais: 239 testes aprovados.
- [ ] Verificar uma conversa real no WhatsApp após publicar; envio real não faz parte dos testes automatizados.

## Início do atendimento em mensagens menores
- [x] Separar a abertura das 08h em saudação, promoção, cardápio e perguntas, preservando a continuidade e a prevenção de repetição.
- [x] 30 testes aprovados: abertura em quatro mensagens, continuidade e passagem das 10h sem repetição; envio real depende da publicação.

## Complemento do roteiro de marmitas
- [x] Incluir promoção das 08h às 10h e aceitar pedidos até 14h20, preservando scripts normais, confirmação e atendimento noturno.
- [x] 61 testes aprovados, incluindo conversa simulada, confirmação, horários e ausência de geração por IA no fluxo de marmitas.
- [ ] Publicar e verificar uma conversa real no WhatsApp; não foi enviado pedido ou mensagem a cliente real durante os testes.

## Mensagem após confirmação
- [x] Usar somente o aviso único do pedido aceito, sem mensagem anterior à confirmação nem repetição por reenvio.
- [x] 35 testes aprovados: bloqueio antes de confirmação, envio e repetição; entrega real ainda não verificada no WhatsApp.

## Anexos sem respostas duplicadas
- [x] Unificar agradecimento, deduplicar eventos e agrupar anexos próximos sem alterar pagamentos.
- [x] Testar recebimentos repetidos e pausa por atendimento humano: 54 testes aprovados; envio real de anexo ainda não verificado.

## Limpeza solicitada e arquivo de atendimento
- [x] Limpar contadores de mensagens não lidas e reconhecer avisos de erro sem reenviar mensagens.
- [x] Finalizar pedidos da cozinha após confirmação explícita do responsável, preservando pagamentos e histórico.
- [ ] Reorganização ampla do atendimento e pagamentos do arquivo: retomada separada da limpeza imediata solicitada.

## Organização diária
- [x] WhatsApp: mostrar somente conversas e mensagens do dia de Eunápolis por padrão, com histórico separado e sem exclusão.
- [x] Pagamentos: lista de pendentes com busca e total, incluindo entregues não pagos, e janela de baixa manual compartilhada; valores parciais continuam sujeitos à limitação existente do recebimento.
- [x] Verificar regras: 33 testes passaram; Hoje, Histórico, conversa e janela de baixa verificados na conta autorizada e em 890×674, sem movimentar dinheiro real.

- [x] 1. Receber sem "Falha no pagamento": admin+caixa, duplicado bloqueado, registro manual, total/recebido/saldo, dados mantidos em erro — testado no navegador (dinheiro, duplicado, admin)
- [x] 2. Comprovante direto da mensagem do WhatsApp: botão "Vincular ao pedido" na imagem/PDF com escolha de pedido — pendente: teste com arquivo real recebido
- [x] 3. Etapa única: Novo → Em preparo → Pronto → Saiu para entrega → Entregue / Retirado — testado (transições, guards, saída e baixa de entrega)
- [x] 4. Pagamento separado da etapa — testado (pago permanece "Em entrega")
- [x] 5. Abas com contadores no Caixa (Novos, Cozinha, Prontos, Em entrega, Finalizados) + cartões com tempo, cliente, itens e pagamento
- [x] 6. Pedidos inconsistentes: nenhum encontrado (filas vazias, entregas consistentes); guards novos impedem recorrência
- [x] 7. Testes: 159 testes + fluxo real balcão e delivery no navegador; build OK

## Botão único de recebimento no lançamento
- [x] Remover “Receber e enviar à cozinha”; restam “Enviar pedido à cozinha” (sem receber) e “Receber” (dá baixa, finaliza e imprime no caixa).
- [x] 9 testes do recebimento aprovados, tipagem verificada e tela do caixa conferida em 1280×1800 sem registrar pagamento real; impressora física não acionada.

## Endereço e localização da loja no WhatsApp
- [x] Reconhecer perguntas sobre endereço, localização, como chegar e retirada sem alterar o pedido em andamento.
- [x] Enviar a mensagem combinada e o pino nativo nas coordenadas informadas, com link do Maps somente se o formato nativo for recusado.
- [x] Testar o roteiro e os envios simulados sem criar pedidos nem enviar mensagens reais: 248 testes de WhatsApp, tipagem e build aprovados.

## Pedidos do cardápio público no WhatsApp
- [x] Pedido do cardápio já registrado não inicia outro resumo nem pergunta “Posso confirmar?” ou pede “SIM”.
- [x] Enviar a confirmação somente depois do aceite da loja; para Pix, enviar a chave combinada em seguida, sem reenviar pedidos antigos.
- [x] Setenta testes aprovados e build OK; nenhum pedido criado nem mensagem real enviada durante a validação.

## Silêncio do robô depois de qualquer pedido
- [x] Identificar o pedido, pausar o atendimento e cancelar lembretes automáticos pendentes sem bloquear aceite, Pix ou mensagens manuais.
- [x] Impedir que saudações, dúvidas ou “quero outro pedido” retomem o robô no mesmo atendimento; somente novo atendimento após finalização pela equipe.
- [x] 248 testes de WhatsApp, typecheck e build aprovados, sem criar pedidos nem enviar mensagens reais.

## Novos horários de agendamento
- [x] Marmitas às 08:00 e pedidos noturnos às 16:00 no cardápio, robô e validação; preparo e encerramento preservados.
- [x] 48 testes aprovados, validação no banco confirmada e cardápio celular conferido às 08:00 e 16:00 sem erros; compra real não exercida porque o bloqueio existente de estoque esgotado está ativo, mantido sem alteração. Publicação necessária para atualizar as telas e o robô.

## Acompanhamento do pedido C1299
- [x] Preservar o resumo do pedido já registrado no cardápio completo e na Marmita do Dia quando novos pedidos forem bloqueados, sem alterar a comanda 575 nem criar outra.
- [x] Nove testes aprovados, incluindo C1299 com o modo esgotado ativo e novos pedidos bloqueados; resumo e detalhes conferidos no celular nas duas páginas reais, sem erros. Publicação necessária para atualizar o site oficial.

## Entregas desaparecendo dos motoboys
- [x] Conferir lista do entregador, pagamentos, encerramento individual/em lote, sincronização e liberação de turno: nenhuma conclusão em lote ou callback externo encontrado nos últimos sete dias; causa ainda não comprovada.
- [x] Registrar automaticamente autor, estado e rota antes/depois de cada alteração, sem modificar registros anteriores.
- [x] Exigir confirmação também nas baixas individuais pela loja.
- [x] 30 testes aprovados; auditoria validada em transação desfeita; confirmação e cancelamento conferidos com sessão administrativa na tela real, sem dar baixa. Causa histórica não comprovada; confirmação nas telas requer publicação.

## Histórico das entregas concluídas pelo motoboy
- [x] Mostrar cada entrega concluída na própria conta, com data e horário da finalização, busca, filtro por dia e detalhes de endereço e itens.
- [x] Preservar a autorização atual do banco, sem expor outros entregadores, valores históricos ou novas baixas; 10 testes aprovados e fluxo móvel verificado com dados fictícios isolados, sem erros, rolagem lateral ou alteração de entregas reais. Publicação necessária para atualizar o site e o aplicativo.

## Editor de fluxos WhatsApp
- [x] Área de fluxos atuais e novos, edição por etapas, mídia privada e prévia; criação e persistência conferidas no computador/celular.
- [x] Execução individual persistida, espera e digitação pelo envio oficial, com horários e janela de 24h; execução testada com envio simulado.
- [x] 61 testes aprovados, tela conferida, permissões restritas e atualização obrigatória de pacote aplicada. Envio real de mídia e indicador no aparelho não verificados.
- [ ] Publicar e conferir envio em aparelho real; depende da publicação e de contato escolhido pelo responsável.
- [x] Início por palavra-chave exata ou manual; identidade de mensagem única e pausas humanas preservadas.

## Pagamentos e descontos por período
- [x] Lançamento em diálogo com descrição, valor brasileiro validado e atualização dos totais; pagamentos e histórico preservados.
- [x] Semana atual de segunda a domingo por padrão, opção mensal e carregamento dos dois meses na virada.
- [x] 14 testes aprovados e build OK; tela em computador/celular confirmou lançamento real temporário, saldo atualizado, recarga, visão mensal e remoção auditada. Dados temporários removidos; nenhum acerto real alterado.
- [ ] Publicar para aparecer no site oficial e nos aplicativos; depende da publicação.

## Consumo para descontar de funcionários
- [x] Comanda inteira como débito de qualquer atendente ou entregador, na baixa e no recebimento direto do Admin/Caixa, sem dinheiro na gaveta.
- [x] Pagamento e débito em uma operação única, com descrição dos itens, idempotência, valores negativos na planilha geral e semanal/mensal do entregador.
- [x] 37 testes aprovados; verificação transacional desfeita confirmou R$ 39,80, permissões, duplicidade e gaveta inalterada. Fluxo real temporário pela tela confirmou comanda #971, Lucas teste, −R$ 39,80 e separação fora da gaveta; dados fictícios removidos e ausência conferida. Build OK.
- [ ] Publicar para aparecer no site oficial e nos aplicativos; depende da publicação.

## Consumo de Lucas fora das entradas
- [x] Conferir comanda #966 e excluir consumo da equipe dos totais recebidos do Caixa, cabeçalho e histórico, preservando quitação e débito.
- [x] 14 testes aprovados; tela real confirmou R$ 120,77 fora do faturamento do turno e R$ 0,00 recebido na comanda #966, com débito preservado. Nenhum registro real alterado.
- [ ] Publicar para atualizar o site oficial; depende da publicação.

## Textos nativos do robô nos fluxos
- [x] Exibir 13 mensagens nativas reais com edição de texto/palavras-chave e restauração, sem recriar o atendimento.
- [x] Salvamento por mensagem em função administrativa instalado; acesso anônimo bloqueado e autorização administrativa conferidos. 116 testes passaram; tela no computador/celular conferida sem alterar textos reais nem enviar mensagens.
- [ ] Publicar e conferir o primeiro texto salvo/envio no aparelho; depende da publicação e de uma alteração real escolhida pelo administrador.

## Silêncio do robô após pedido confirmado
- [x] Identificar a comanda #992 e os dois registros equivalentes do telefone; pausar imediatamente a conversa sem alterar o pedido.
- [x] Bloquear interpretação, respostas pendentes e fluxos automáticos após confirmação no mesmo turno, com conferência após digitação.
- [x] 122 testes aprovados e build OK; conversa da Sâmia conferida na tela com robô pausado, sem envio real.
- [ ] Publicar a proteção geral; depende da publicação.

## Proporções e etapas recolhidas do WhatsApp
- [x] Novos bem maior, com cartões e textos ampliados; Em atendimento menor; Já pediram e Pagos recolhidos com botões de abrir/recolher e contadores.
- [x] Conferido em 1280×1800 e 770×585: proporções, abertura/recolhimento das duas etapas, abertura da conversa e campo de envio sem mandar mensagem; build OK.
- [ ] Publicar para atualizar o site oficial; depende da publicação.

## Localização do cliente no cardápio
- [x] Exigir GPS autorizado em pedidos de entrega e guardar coordenadas no endereço, sem exigir na retirada.
- [x] Priorizar o ponto salvo no mapa; correção existente permanece disponível após designação e o entregador recebe o endereço atualizado pela leitura protegida periódica.
- [x] Trinta e um testes de GPS autorizado/negado, retirada e endereço aprovados; seis casos no Lovable Cloud aprovados sem criar pedidos. Cardápio real indisponível: captura completa na tela pública não exercitada.
- [ ] Publicar e conferir GPS físico e mapa no celular; depende da publicação e dos aparelhos.

## Robô sem responder à noite (+55 73 9957-8054)
- [x] Causa: abertura da noite descartada quando o cliente mandava duas mensagens seguidas ou tinha atendimento antigo nunca encerrado; depois disso o robô ficava calado no turno.
- [x] Abertura mantém o envio, atendimento antigo reinicia no novo expediente e abertura descartada é reagendada; 164 testes do robô aprovados, sem enviar mensagens reais.
- [ ] Publicar para o robô oficial usar a correção; depende da publicação.

## Busca de pedidos com histórico completo
- [x] Botão "Buscar pedido" em todas as abas do administrador e do Caixa (nome, telefone, número do pedido ou da comanda).
- [x] Histórico: atendente, baixa (quem e como), cancelamento (quem e motivo), edições, ajustes, entrega e comprovantes.
- [x] Conferido no Caixa (dados fictícios), no celular e na conta de administrador (leitura real); 5 testes novos.

## Fila única de entregas por entregador
- [x] Aplicativo do entregador sem abas de rota: uma lista numerada com todas as entregas pendentes; iniciar/chegada/entrega usam o lote real da entrega.
- [x] Rotas (equipe): um cartão por entregador na mesma ordem, com arrastar entre lotes; ações de lote usam o route_id real.
- [x] Testes: 7 novos de tela/ordenação e teste de banco aprovado em banco temporário isolado (3 entregas em 3 lotes, novo pedido, transferência, conclusão, chegada, permissões).
- [ ] Aplicar `.lovable/sql/courier_delivery_sequence.sql` no banco (aguarda aprovação do responsável); até lá a lista única aparece, mas arrastar não salva.
- [ ] Publicar após validar; depende da aprovação e da publicação.

## Mapa amplo com cidade inteira
- [x] Restaurar proporção 30% lista / 70% mapa e enquadramento sem cortar Sapucaeira ou Dinah Borges; contornos manuais preservados.
- [x] Rodinha começa travada, com botão para liberar e travar novamente.
- [x] Computador e celular conferidos com cidade inteira, limite de afastamento e rodinha bloqueada/liberada; 12 testes aprovados e checagem sem erros. Sem publicar.

## Área vermelha do mapa
- [x] Preservar mapa amplo e contornos; escurecer a região externa sem cortar a área atendida.
- [x] Liberar somente a rodinha, preservando o zoom mínimo mesmo com o botão ativo.
- [x] Computador (inclusive tamanho da captura) e celular conferidos; rodinha aproxima e não afasta além da área. 19 testes passaram e checagem sem erros; nenhuma entrega alterada e nada publicado.

## Entregadores: pedidos compactos
- [x] Separar cartões numerados, compactar informações e mostrar WhatsApp somente como botão.
- [x] Reunir detalhes e ações em abertura individual, preservando contato, horários, avisos e sequência.
- [x] Computador e celular conferidos com entregas reais, detalhes abertos sem alterações; nove testes aprovados e checagem sem erros. Nada publicado.

## Pedidos prontos e posição do mapa
- [x] Compactar cartões mantendo distrito, endereço, horários, avisos e ações.
- [x] Colocar mapa acima dos controles e informações.
- [x] Treze testes passaram; computador e celular conferidos com distrito e contato visíveis, mapa acima dos controles e sem alterar dados reais. Checagem sem erros.

## Rolagem livre em Rotas
- [x] Retirar rolagens internas da coluna e das entregas de cada motoboy; usar a rolagem normal da página sem espaço inferior reservado.
- [x] Notebook e celular: rodinha sobre pedidos move a página, histórico no fim acessível e sem faixa inferior reservada; mapa manteve 438 × 432 px no notebook. 32 testes passaram e checagem sem erros.

## Listas limitadas em Rotas
- [x] Pedidos prontos e Entregadores com barras internas e altura limitada, mantendo títulos, busca e ações acessíveis; página continua livre fora das listas.
- [x] Notebook e celular: listas rolam dentro dos quadros, entregador expande sem alongar o painel, histórico acessível e sem rolagem horizontal. Treze testes aprovados; nenhum registro alterado.

## Horários atualizados e turno automático
- [x] Ajustar marmitas até 15:30 e noite até 23:30 no WhatsApp, cardápio e validação, preservando encerramento de estoque.
- [x] Trocar turno das novas comandas automaticamente por período e dia, preservando antigas; regra aplicada no Lovable Cloud.
- [x] Corrigir confirmação noturna, inclusive às 22:49 e após encerramento; 234 testes passaram e numeração/horários validados em PostgreSQL isolado com rollback.
- [x] Cozinha, abertura manual, cardápio e Marmita do Dia conferidos na prévia autenticada sem gravações nem mensagens reais; checagem sem erros.
- [ ] Publicar para atualizar mensagens e horários no site em uso; impressão física e recebimento real de confirmação não conferidos.
