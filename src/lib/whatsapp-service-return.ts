/** A continuation of a recent unanswered inbound contact, never a promotional campaign. */
export const SERVICE_RETURN_MESSAGE = 'Oi! Tudo bem? 😊\n\nDesculpa por não conseguirmos te atender antes, mas já voltamos a funcionar!\n\nConfira nosso cardápio e já garanta seu pedido:\n👉 https://ultraconnectbrasa.com.br/cardapio';

export function isServiceReturnJob(key: string): boolean {
  return key.startsWith('service-return:');
}