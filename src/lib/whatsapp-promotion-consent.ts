/** Generic answers are candidates only; the database must verify invitation context. */
export const PROMOTION_INVITATION = 'Podemos te enviar novidades e promoções da Ultraconnect Sabor e Brasa por aqui? 😊\n\nÉ opcional e não muda nada no seu pedido. Responda sim ou não.\n\nSe mudar de ideia depois, é só responder SAIR PROMOÇÕES.';

export function isPromotionChoice(text: string): boolean {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  return ['quero promocoes', 'nao quero promocoes', 'sair promocoes'].includes(normalized);
}

export function isPromotionReplyCandidate(text: string): boolean {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return isPromotionChoice(text) || normalized === 'sim' || normalized === 'nao';
}
