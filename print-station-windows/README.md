# Ultrabrasa Print 2.1 — Windows x64
Aplicativo separado do caixa/PDV. Usa a fila de impressão única da Ultrabrasa e envia ao driver Windows sem confirmar pelo navegador. Não usa Chrome aberto, QZ Tray, Electron ou servidor local. Abre diretamente o endereço publicado https://ultraconnectbrasa.com.br/print-station; a tela nativa permanece disponível durante falhas de página.

## Uso (Windows 10/11 x64)
1. Extraia o ZIP completo para uma pasta permanente (por exemplo, Documentos\UltrabrasaPrint); não abra o EXE diretamente no ZIP.
2. Encerre a versão anterior pelo ícone perto do relógio antes de abrir a nova; mantenha o perfil de sessão e a configuração da Epson. Confira o driver da Epson TM-T20 e papel de 80 mm nas preferências de impressão do Windows.
3. Abra UltrabrasaPrint.exe. Se o Microsoft Edge WebView2 Runtime não estiver instalado, use o instalador oficial em https://developer.microsoft.com/microsoft-edge/webview2/ .
4. Nesta atualização, o domínio mudou: talvez seja necessário entrar novamente e cadastrar a estação pelo administrador, após o teste. Não desative a central nem reenvie trabalhos incertos automaticamente. Escolha a Epson no seletor do programa. Entre com email/senha da conta autorizada (admin ou caixa) da Ultrabrasa. Para cadastrar/trocar o computador, use admin.
5. Clique em Imprimir teste e confira o papel antes de ativar a central. Recarregue o PDV nos outros dispositivos antes de ativar.
6. Cadastre este computador na central. Pedidos novos enviados à cozinha são impressos automaticamente; pedidos antigos não entram na fila. Se havia uma central anterior ativa, a troca só ocorre sem trabalho em envio.
7. Marque Iniciar com Windows se desejar. Fechar/minimizar mantém o ícone perto do relógio. Para encerrar de verdade, use Sair e parar impressão no menu do ícone.
8. Mantenha o notebook ligado, conectado e sem suspensão. Se uma impressão ficar incerta, confira o papel antes de reenviar.

O programa usa o .NET Framework 4.8 do Windows e o runtime compartilhado WebView2. Não grava a senha, usa a sessão do site no perfil local separado. O retorno de impressão nativa confirma o envio ao Windows, não garante papel impresso. O indicador nativo confirma a resposta da página e a seleção do driver, não a saída física ou o contato com a fila; a área central mostra o servidor e os trabalhos. A logo original é incorporada ao EXE e ao ícone da janela/bandeja. Em falha, a central tenta reconectar sem reimprimir automaticamente trabalhos incertos. Use Reconectar se necessário. Não alterar/editar a instalação enquanto o programa estiver rodando. O pacote não possui assinatura de código; instale somente o artefato da compilação do repositório Ultrabrasa.

