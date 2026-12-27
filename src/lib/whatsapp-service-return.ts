/** A continuation of a recent unanswered inbound contact, never a promotional campaign. */
export const SERVICE_RETURN_MORNING_MESSAGE =
  'Bom dia, {{primeiro_nome}}! Tudo bem? 😊\n\nOntem não consegui te atender e fiquei te devendo esse atendimento. Passei aqui pra te avisar que hoje já estamos funcionando com nossa marmita de churrasco por apenas R$ 19,90!\n\nComo acaba rapidinho, quis te avisar logo cedo pra você conseguir garantir a sua hoje. ❤️\n\n👉 https://ultraconnectbrasa.com.br/marmita-do-dia';

export const SERVICE_RETURN_EVENING_MESSAGE =
  'Oi, {{primeiro_nome}}! Tudo bem? 😊\n\nOntem tivemos uma demanda muito alta e não consegui te atender. Me desculpa por isso!\n\nPassei aqui pra te avisar que hoje já estamos funcionando com nossos espetinhos na brasa, hambúrgueres artesanais e acompanhamentos.\n\nQuis te avisar com antecedência pra você conseguir garantir seu pedido hoje. Vamos preparar tudo com muito carinho pra você! ❤️\n\n👉 https://ultraconnectbrasa.com.br/cardapio';

export const SERVICE_RETURN_MESSAGE = SERVICE_RETURN_EVENING_MESSAGE;

export function serviceReturnMessage(shift?: string | null): string {
  return shift === 'morning' ? SERVICE_RETURN_MORNING_MESSAGE : SERVICE_RETURN_EVENING_MESSAGE;
}

export function isServiceReturnJob(key: string): boolean {
  return key.startsWith('service-return:');
}