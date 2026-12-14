/** A continuation of a recent unanswered inbound contact, never a promotional campaign. */
export const SERVICE_RETURN_MESSAGE = 'Oi! Tudo bem? 😊\n\nNão conseguimos atender você quando nos chamou. Nosso atendimento já voltou.\n\nVocê ainda precisa de ajuda? Estamos por aqui! ❤️';

export function isServiceReturnJob(key: string): boolean {
  return key.startsWith('service-return:');
}