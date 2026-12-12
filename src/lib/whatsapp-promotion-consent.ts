/** Deliberately explicit commands: a generic SIM may confirm an order, never marketing. */
export const PROMOTION_INVITATION = 'Você quer receber novidades e promoções da Ultraconnect Sabor e Brasa pelo WhatsApp? É opcional e não interfere no seu pedido.\n\nPara autorizar, responda: QUERO PROMOÇÕES\nPara recusar: NÃO QUERO PROMOÇÕES\nPara cancelar depois: SAIR PROMOÇÕES';

export function isPromotionChoice(text: string): boolean {
  const normalized = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  return ['quero promocoes', 'nao quero promocoes', 'sair promocoes'].includes(normalized);
}

export function isPromotionOpening(key: string): boolean {
  return key.startsWith('first-contact:') || key.startsWith('night:') || key.startsWith('delivery-time-menu:') || key.startsWith('campaign:') && key.includes(':afternoon:1:');
}