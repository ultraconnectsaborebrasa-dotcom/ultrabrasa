## v13 (1.12.0)
- GPS em serviço de primeiro plano independente do WebView: minimização, tela bloqueada e remoção dos recentes não o encerram por decisão do app. Android pode recriar um serviço interrompido pelo sistema; sempre confirma credencial, autorização e turno antes de coletar.
- Recuperação de internet e provedores no próprio serviço; mantém somente a leitura recente e respeita a confirmação de turno (tolerância offline de 60 s, depois espera reconexão sem armazenar posições). Falhas temporárias da API não revogam o vínculo. Bloqueio parcial de CPU com prazo e liberação fora do turno, sem manter a tela ligada.
- O botão Voltar físico mostra aviso discreto, sem voltar à autenticação. Pressionar Home/minimizar funciona normalmente. A saída do turno, saída da conta, revogação e parada pelo usuário/sistema continuam respeitadas. Não reinicia no boot.
- Habilite localização precisa e notificações, e confira Bateria > Sem restrições nas configurações quando o fabricante suspender o app. A estabilidade do GPS físico e a instalação por cima dependem de teste no aparelho e da assinatura original.

## v12 (1.11.0)
- Login Google: o site reconhece a v1.3 e as versões posteriores do aplicativo e confirma a saída de conta. Publicação web separada do APK.
- GPS prioriza satélite recente com precisão de até 30 m; aceita fallback até 60 m quando necessário e rejeita leituras piores. Intervalo de coleta GPS de 2 s na aquisição e 5 s com sinal estável; envio continua limitado a 5–10 s e sujeito a turno e consentimento.
- Voltar sem histórico minimiza; remover o task dos recentes ainda encerra o GPS. O aviso de localização aproximada apresenta acesso às configurações.
- A assinatura original é necessária para atualizar por cima; a precisão física, retorno Google e instalação exigem teste no aparelho real.

# Ultraconnect Entregas — Android

## v11 (1.10.0)
- GPS nativo conserva o receptor em falhas breves de internet após confirmação de turno (até 60 s sem nova confirmação); não força reinício por demora do satélite; envia posições novas e filtradas em ciclos de 5–10 s conforme movimento e conexão. Não armazena fila offline.
- Permissões do Android verificadas antes de solicitar, avisos de aproximação uma vez e botão Fechar não encerra o app. Se o sistema revogar ou usar Perguntar sempre, pode ser necessário autorizar manualmente no botão GPS/configurações.
- Campainha própria de três batidas, 3 s PCM, canal courier-delivery-alerts-v2 de alta importância; respeita volume, Não perturbe e configurações do aparelho.
- APK usa mesmo pacote e requer assinatura original. A confirmação de instalação sobre v10, GPS em movimento e notificações com tela bloqueada depende de aparelho real.


Aplicativo nativo para os entregadores acessarem ponto, GPS e rotas do sistema Ultraconnect já existente. A versão 1.9.0 (APK v10) adiciona câmera ao leitor de QR Code das comandas, mantém as regras de localização da v9 e o retorno seguro do Google. Instalação, Google externo, precisão e bateria continuam dependendo de aparelho real.

## O que o app usa

### Câmera para ler comandas (v10)
- A permissão Android de câmera é solicitada ao abrir o leitor de QR Code, sem solicitar microfone. O WebView só autoriza vídeo na origem HTTPS oficial que está aberta na tela, e descarta pedidos cancelados ou ao navegar.
- Se a permissão for negada, abra Configurações > Aplicativos > Ultraconnect Entregas > Permissões > Câmera. Depois reabra o leitor. Fechar o leitor libera a captura.
- A lista única de entregas, venda de marmita e telas de dados dependem da versão web publicada; a câmera nativa exige o APK v10. A atualização precisa manter o pacote e a assinatura da v9. Compilação, assinatura e teste em aparelho real ainda pendentes de confirmação.


### Recuperação do GPS (v7)
- Versão 1.6.0 (versionCode 7): com consentimento e vínculo válidos, o aplicativo aberto verifica novamente o serviço a cada 30 segundos. Ao minimizar, o serviço já iniciado continua; fechar o aplicativo mantém a parada do GPS.
- A saída do turno interrompe a coleta, mas mantém a conferência visível enquanto o aplicativo continua aberto, permitindo retomar no próximo ponto sem reativação manual. Desativação explícita e revogação continuam encerrando o serviço.
- Trocar ou reativar os provedores de localização reinicia a aquisição. Posições sem atualização há um minuto provocam uma nova aquisição; posições antigas não são reenviadas como atuais.
- Compilação de release, testes Java e lint aprovados. APK assinado com a mesma assinatura da v6, alinhamento e integridade verificados. Instalação, GPS físico, bateria e restrições do fabricante continuam dependendo de um aparelho real.
- A confirmação de recebimento é conteúdo web: publicar o site para atualizar essa tela; instalar a v7 para atualizar a recuperação nativa do GPS. O vínculo inicial e as permissões de GPS/notificações continuam necessários.

- Site oficial: https://ultraconnectbrasa.com.br. O endereço https://ultrabrasa.lovable.app continua autorizado como alternativa publicada.
- As mudanças publicadas no site aparecem ao abrir ou recarregar o aplicativo, sem instalar outro APK. Alterações nativas do Android continuam exigindo uma nova compilação.
- Mesmas contas, permissões, pedidos e rotas do site; não cria outro banco nem armazena uma cópia separada do PDV.
- Internet necessária. A sessão de email e senha fica no WebView do aparelho, separada da sessão do navegador.
- GPS nativo autorizado e vinculado ao próprio entregador, obrigatório durante o turno aberto. O serviço tem aviso permanente sem ação de pausa; o navegador, o fragmento antigo e a função protegida rejeitam pausa enquanto houver turno aberto. A desativação manual aparece somente depois da saída. A partir da v13, remover da lista de recentes não interrompe o serviço pelo aplicativo; Forçar parada e desligar o telefone interrompem.
- Sem ponte JavaScript, acesso a arquivos ou tráfego sem HTTPS. Links externos de navegação, telefone e WhatsApp abrem no aplicativo correspondente.
- Nome: Ultraconnect Entregas. Pacote: br.com.ultraconnect.entregas. Android 8 (API 26) ou superior; versão atual 1.12.0 (versionCode 13).
- O pacote é separado do APK geral anterior, portanto pode ser instalado sem desinstalar o Ultraconnect antigo.

## Gerar APK no Android Studio
O projeto inclui `app/google-services.json` do Firebase cadastrado para o pacote Android e o SDK Firebase Messaging. Esse arquivo contém configuração pública do aplicativo, não a chave privada usada para autorizar envios.

### Notificações Firebase (v6)
- Conexão de envio autorizada na Lovable e verificação `validate_only` aprovada, sem enviar avisos reais.
- Configuração Android conferida e incluída na pasta do aplicativo; Gradle prepara a inicialização do Firebase na próxima compilação.
- A v6 registra/renova o token FCM pelo vínculo privado do aparelho e recebe mensagens de novas entregas com canal de alta importância, som, vibração e abertura das entregas. Não usa tópico compartilhado nem depende do GPS estar ligado. Uma fila privada revalida entregador, turno e pedido antes do envio; o sistema publicado precisa conter as novas funções de envio.
- No ícone de avisos da barra Android, autorize notificações, teste som/aviso e abra as configurações de Novas entregas. O usuário deve permitir som e exibição na tela; silencioso, Não perturbe, Forçar parada e restrições do fabricante podem impedir alertas. Não se força a abertura da tela nem se coleta GPS quando o app está fechado.
- A v6 (1.5.0, versionCode 6) foi compilada com testes e lint aprovados. Recepção, som e abertura física ainda precisam ser verificados no aparelho. Publicação e instalação da nova versão são necessárias; publicar o site sozinho não atualiza o código Android.
- Não adicionar ponte JavaScript nem expor tokens de sessão para integrar o WebView. O registro do aparelho precisa preservar as contas e permissões existentes.
- A v3 precisa ser instalada; publicar o site não atualiza o código nativo dos APKs antigos.

### Google e retorno ao aplicativo (v4)
1. No aplicativo, escolha Entrar na conta e Continuar com Google; o Android abre o navegador seguro.
2. Continue com Google e escolha a conta liberada pela loja.
3. Toque em Voltar ao aplicativo e confirme a abertura no Android. O WebView restaura a sessão e verifica as permissões existentes.
4. O início cria uma chave efêmera e um estado de uso único, válidos por cinco minutos. A sessão retorna cifrada (RSA-OAEP SHA-256 + AES-256-GCM) num intent explicitamente direcionado ao pacote, sem chave privada ou sessão em disco/ponte JavaScript. O fragmento interno é removido antes de restaurar a sessão.
5. Se o Android encerrar o processo ou o login expirar, inicie novamente pelo aplicativo. Nenhum token OAuth deve ser colocado em logs ou anexos.
6. O retorno Google exige v4 e publicação da página /android-login. A v4 usa a mesma assinatura da v3 e pode atualizá-la sem desinstalar; versões com outra assinatura exigem reinstalação.

### Ativar GPS em segundo plano
1. Na v9 (1.8.0), entre na sua conta de entregador: Minha localização conecta automaticamente o aparelho, sem mostrar código ou token.
2. Se a conexão falhar, toque em Ativar localização na própria página. Versões anteriores precisam instalar a v9; o site atualizado não altera o código nativo dos APKs antigos.
3. Autorize localização precisa e notificações. Android 13+ pede separadamente. Localização Enquanto usa o app permite o serviço visível continuar em segundo plano; não é solicitada coleta oculta permanente.
4. Registre a entrada. A página envia ativação explícita ao aparelho; o serviço confere turno e autorização antes de coletar e não guarda uma fila de posições antigas.
5. Durante o turno, não existe Pausar GPS no aviso nem Desativar localização na página. Tentativas por versões antigas são conferidas no servidor e não interrompem a coleta. A saída desativa os aparelhos e remove a posição; depois dela, a desativação manual fica disponível.
6. O GPS nativo é solicitado a cada dois segundos na aquisição e cinco segundos com sinal estável; a rede a cada dez; uma leitura de rede menos precisa não substitui uma posição GPS recente melhor. Frequência de envio continua limitada pelas regras existentes. A precisão real depende do aparelho e do ambiente.
7. Vínculos duram até 30 dias. A credencial local fica criptografada no Android Keystore e só permite GPS, não pedidos ou finanças. Na v13 remover dos recentes mantém o serviço visível quando o Android permite; reabrir durante o turno retoma a recuperação se o sistema o interrompeu.

Android pode interromper serviços após Forçar parada, reiniciar o celular ou por restrições de bateria. Reabra o aplicativo nesses casos; não há coleta invisível nem reinício após boot.

1. Instale Android Studio estável: https://developer.android.com/studio.
2. Abra esta pasta no Android Studio e aguarde o Gradle Sync.
3. Em Settings > Build, Execution, Deployment > Build Tools > Gradle, selecione Gradle JDK 17.
4. Em Tools > SDK Manager, instale Android SDK Platform 35, Build-Tools 35.0.0 e Platform-Tools. Aceite as licenças.
5. Para desenvolvimento, execute `./gradlew assembleDebug` no macOS/Linux ou `.\gradlew.bat assembleDebug` no Windows.
6. O APK de desenvolvimento fica em `app/build/outputs/apk/debug/app-debug.apk`.

## Assinatura para distribuição própria
Para distribuição própria, use uma chave de assinatura guardada fora do projeto. Não envie chaves nem senhas ao chat. A assinatura temporária da v2 não está disponível; a v3 tem nova assinatura, portanto exige reinstalação e novo login. Os dados da loja permanecem na Cloud. A assinatura v3 está preservada fora do repositório, em metadados privados, para futuras atualizações; nunca incluí-la em entregas de fonte.

## Antes de distribuir
1. Instale em um aparelho Android real e abra o Ultraconnect Entregas.
2. Entre com a conta de um entregador e confira ponto, estoque, rotas, endereços e pagamentos permitidos.
3. Vincule e autorize o GPS, bata a entrada, abra outro aplicativo e bloqueie a tela; confira uma posição real atualizada no painel administrativo.
4. Registre a saída e confirme que a localização deixou de ser compartilhada.
5. Teste botão Voltar, teclado, retorno de uma rota externa, falta de internet e persistência da sessão.

## Verificação desta entrega
- v9 (1.8.0, versionCode 9): `assembleRelease`, `testDebugUnitTest` e `lintRelease` concluídos; nove testes Android sem falhas, incluindo escolha da posição recente mais precisa.
- APK final alinhado para páginas de 16 KB, assinatura válida e mesmo certificado SHA-256 da v8, permitindo atualização pela mesma identidade.
- Dezoito testes web aprovados. Fluxo móvel com entregador fictício confirmou entrada, posição de 7 metros, ausência de desativação durante o turno, saída e liberação posterior, sem rolagem lateral nem erros de execução; dados fictícios removidos.
- Verificação protegida em transação desfeita confirmou recusa de pausa nativa e autenticada com turno aberto, preservação da posição, encerramento na saída e pausa permitida depois.
- Publicação, instalação, precisão real, bateria e restrições do fabricante ainda dependem de aparelho físico. A partir da v13, remover da lista de recentes não interrompe o serviço pelo aplicativo; Forçar parada e desligar o telefone interrompem.
