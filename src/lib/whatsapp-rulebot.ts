import type { Business, ConversationDraft } from './whatsapp-business';
import { validAddressField, validCustomerName } from './whatsapp-business';
import { isPromotionChoice } from './whatsapp-promotion-consent';
import { personalizeRobotMessage } from './whatsapp-personalization';

/** Bot tradicional (sem IA): textos fixos, janelas de horário e extração por regras. */
export const GREETING_MESSAGE = 'Olá, tudo bem?';
export const LUNCH_CLOSED_MESSAGE = 'Infelizmente, os pedidos de marmitas de hoje já foram encerrados!\n\nAgradecemos muito pela procura e pela preferência.\n\nAmanhã estaremos recebendo novos pedidos a partir das 06:00.\n\nSerá um prazer atender você!';
export const NIGHT_MESSAGE = 'Olá, tudo bem?\n\nJá estamos nos preparando para atender você nesta noite!\n\nA partir das 16:00 temos salgados, acompanhamentos e hambúrgueres disponíveis. Os preparos começam às 18:00.\n\nMe conta o que você gostaria de pedir!';
export const NIGHT_MENU_MESSAGE = 'Boa noite, {{primeiro_nome}}! Tudo bem? 😊\n\nQue tal o melhor hambúrguer de Eunápolis hoje?\n\nTemos hambúrgueres artesanais a partir de R$ 22,00, espetinhos a partir de R$ 8,00 e combos a partir de R$ 34,99.\n\nE a entrega é por nossa conta, em qualquer bairro de Eunápolis!\n\nFaz seu pedido pelo cardápio que já adiantamos o preparo pra você:\n👉 https://ultraconnectbrasa.com.br/cardapio';
export const NIGHT_REMINDER_MESSAGE = '{{primeiro_nome}}, conseguiu fazer seu pedido? Se precisar de uma ajudinha, posso montar por aqui mesmo pra você! 😊';
export const NIGHT_REMINDER_DELAY_MS = 5 * 60 * 1000;
export const isNightOpeningJob = (key: string) => key.startsWith('night-opening:');
export const isNightReminderJob = (key: string) => key.startsWith('night-reminder:');
export function personalizeNightMessage(text: string, name?: string | null) {
  return personalizeRobotMessage(text, name, false);
}
/** Resposta curta "já estamos atendendo" com o link do cardápio, usada a partir das 18:00. */
export const NIGHT_SERVING_MENU_MESSAGE = 'Já estamos atendendo! Confira nosso cardápio digital: https://ultraconnectbrasa.com.br/cardapio e me conta o que você gostaria de pedir.';
export const nightOpeningMessage = (now = new Date()) => spHM(now) >= '18:00' ? NIGHT_MENU_MESSAGE : NIGHT_MESSAGE;
/** A partir das 18:00 o cardápio digital substitui o aviso de "começa às 16:00". */
const nightHoursReply = (now: Date) => spHM(now) >= '18:00' ? NIGHT_SERVING_MENU_MESSAGE : 'A partir das 16:00 temos salgados, acompanhamentos e hambúrgueres. Os preparos começam às 18:00.';
export const AFTERNOON_MESSAGES = [
  'Boa tarde, tudo bem? 😊 Nosso atendimento da noite começa a partir das 16:00, com hambúrgueres, espetinhos, salgados e acompanhamentos. Os preparos começam às 18:00.',
  'Você já pode escolher seu pedido no nosso cardápio digital: https://ultraconnectbrasa.com.br/cardapio\n\nDá uma olhadinha e me conta o que você gostaria de pedir. Se precisar de ajuda, estou por aqui!',
] as const;
export const AFTERNOON_REMINDER_MESSAGE = 'E aí, conseguiu escolher? Se precisar de ajuda, posso montar seu pedido por aqui mesmo! 😊';
export const AFTERNOON_REMINDER_DELAY_MS = 5 * 60 * 1000;
export const isAfternoonMenuJob = (key: string) => key.startsWith('campaign:') && key.includes(':afternoon:1:');
export const isAfternoonReminderJob = (key: string) => key.startsWith('afternoon-reminder:');
export const CLOSING_MESSAGE = 'Infelizmente, hoje já encerramos nossos atendimentos!\n\nNossa demanda foi muito alta e todos os pedidos foram atendidos.\n\nAmanhã estaremos funcionando normalmente. Então, já garanta seu pedido mais cedo para não ficar sem!\n\nAgradecemos pela compreensão e preferência. Deus abençoe!';
export const HANDOFF_MESSAGE = 'Vou encaminhar sua mensagem para um atendente, que vai ajudar você por aqui.';
export const CONFIRM_HINT = 'É só responder *SIM* para eu confirmar seu pedido. Se quiser mudar algo, me fala o que corrigir.';
export const ORDER_CONFIRMATION_REMINDER_DELAY_MS = 2 * 60 * 1000;
export const isOrderConfirmationReminderJob = (key: string) => key.startsWith('confirmation-reminder:');
export const FIRST_CONTACT_MESSAGE = 'Olá! Tudo bem? 😊 Você pode conferir nosso cardápio do dia e fazer seu pedido por aqui:\n\n👉 https://ultraconnectbrasa.com.br/marmita-do-dia\n\nConfirmando pelo link, seu pedido já chega para nossa equipe e conseguimos adiantar tudo para despachar mais rapidinho!';
export const FIRST_CONTACT_REMINDER_MESSAGE = 'E aí, conseguiu? Se teve alguma dificuldade, posso montar seu pedido por aqui mesmo, sem problema!';
export const FIRST_CONTACT_REMINDER_DELAY_MS = 3 * 60 * 1000;
export const isFirstContactJob = (key: string) => key.startsWith('first-contact:');
export const isFirstContactReminderJob = (key: string) => key.startsWith('first-contact-reminder:');
export const STORE_LOCATION_MESSAGE = 'Claro! Estamos na Rua Lateral do IFBA de Eunápolis, próximo ao Mercado Avenida, na Rua Alcides Lacerda, nº 359.\n\n📍 Vou te enviar nossa localização para facilitar sua chegada!';
export const STORE_LOCATION = { latitude: -16.350000, longitude: -39.574600, name: 'Ultrabrasa', address: 'Rua Alcides Lacerda, 359, Eunápolis - BA' } as const;
export const STORE_LOCATION_MAPS_URL = 'https://www.google.com/maps?q=-16.350000,-39.574600';
export const STORE_LOCATION_MAPS_MESSAGE = `📍 Nossa localização no Google Maps:\n${STORE_LOCATION_MAPS_URL}`;
export const DELIVERY_TIME_MESSAGE = 'Nosso prazo de entrega é de 30 a 45 minutos. 😊\n\n🛵 **PROMOÇÃO: FRETE GRÁTIS para qualquer bairro de Eunápolis!**\n\nVamos confirmar seu pedido?';
export const FREE_DELIVERY_MESSAGE = 'Sim! Estamos na promoção com entrega grátis para qualquer lugar de Eunápolis. 🛵';
/** Perguntas sobre entrega, frete ou taxa (não o prazo): recebem o aviso da promoção de entrega grátis. */
export function isDeliveryQuestion(text: string): boolean {
  const n = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bproblema com\b|\bnao recebi\b|\batras/.test(n)) return false;
  return /frete|taxa de entrega|valor da entrega|preco da entrega|entrega (?:e )?gratis|cobra(?:m)? (?:a )?entrega|quanto (?:e|fica|custa|sai|ta) (?:a |o )?(?:entrega|frete)/.test(n)
    || /\b(?:faz|fazem|tem|trabalha|trabalham|atende|atendem)\b.{0,20}\b(?:entrega|entregas|delivery)\b/.test(n)
    || /\bentrega(?:m|s)?\b.{0,12}\b(?:no|na|em|para|pra|ate)\b.*\?/.test(n);
}
/** Cardápio enviado depois do prazo de entrega: marmita só no horário do almoço; à noite, o cardápio digital. */
export function deliveryMenuFollowUp(now = new Date()): string | null {
  const w = botWindow(now);
  if (w === 'lunch') return lunchMenuOpen(now) ? FIRST_CONTACT_MESSAGE : null;
  if (w === 'night') return spHM(now) >= '18:00' ? NIGHT_SERVING_MENU_MESSAGE : NIGHT_MESSAGE;
  return null;
}
/** Perguntas sobre prazo/tempo de entrega. */
export function isDeliveryTimeQuestion(text: string): boolean {
  const n = norm(text);
  return /\bprazo\b/.test(n)
    || /\b(?:quanto|qnt|qto)\s+tempo\b/.test(n)
    || /\btempo\s+(?:de|pra|para)\s+(?:entrega|entregar|chegar)\b/.test(n)
    || /\bdemora(?:m|r)?\b.*\b(?:entrega|entregar|chegar|pedido|marmita)?/.test(n) && /\bdemora/.test(n)
    || /\b(?:que\s+horas|qual\s+horario)\b.*\b(?:chega|entrega|entregam)\b/.test(n)
    || /\b(?:vai\s+)?(?:chega|chegar)\s+(?:que\s+horas|em\s+quanto)\b/.test(n)
    || /\bem\s+quanto\s+tempo\b/.test(n);
}
export const isStoreLocationJob = (key: string) => key.startsWith('store-location:') || key.startsWith('store-location-pin:');
/** Perguntas sobre a loja não devem ser interpretadas como endereço de entrega ou início de pedido. */
export function isStoreLocationQuestion(text: string): boolean {
  const n = norm(text);
  if (/\bposso\s+retirar(?:\s+(?:o\s+|meu\s+)?pedido)?\b/.test(n)) return true;
  if (/\b(?:meu|minha)\s+(?:endereco|localizacao)\b|\bendereco\s+(?:da|de)\s+entrega\b/.test(n)) return false;
  if (/^(?:e\s+|mas\s+)?a?onde\s+(?:e|fica|ficam|voces\s+ficam|vcs\s+ficam)(?:\s+(?:ai|ae|isso|a\s+loja|o\s+restaurante|voces|vcs|o\s+lugar|o\s+endereco))?\s*\??$/.test(n.trim())) return true;
  if (/\b(?:sua|tua|a|da)\s+localizacao\b|^localizacao\b|\blocalizacao\s+(?:da\s+loja|de\s+voces|de\s+vcs|ai)\b/.test(n)) return true;
  return /\bqual\s+(?:e\s+)?(?:o\s+)?endereco\b/.test(n)
    || /\ba?onde\s+(?:e|fica)\s+(?:ai|ae|a\s+loja|o\s+restaurante|o\s+ultrabrasa|voces|vcs)\b/.test(n)
    || /\bonde\s+(?:voces|vcs)\s+(?:ficam|estao|sao)\b/.test(n)
    || /\bonde\s+fica(?:m)?(?:\s+(?:a\s+loja|o\s+ultrabrasa|voces|vcs))?\b/.test(n)
    || /\b(?:manda|envia|passa|compartilha)(?:r)?\b.*\b(?:localizacao|endereco|mapa)\b/.test(n)
    || /\bcomo\s+(?:faco|chego|faz|fazer)\b.*\b(?:chegar|chego|ai|voces|vcs|loja|ultrabrasa)\b/.test(n)
    || /\bendereco\s+d(?:e|os|as)\s+(?:voces|vcs|loja|ultrabrasa)\b/.test(n);
}
/** Mensagem gerada pelo cardápio digital: o pedido já está registrado no PDV. */
export function isCatalogOrderMessage(text: string): boolean {
  return /^\*?pedido\s+c\d+\*?\s*[—-]/i.test(text.trim()) && /card[aá]pio|cat[aá]logo digital|marmita do dia/i.test(text);
}
/** O link é uma opção: a escolha de pedir na conversa entra na coleta manual existente. */
export function prefersManualOrder(text: string): boolean {
  const n = norm(text);
  if (!/\bpor aqui(?: mesmo)?\b/.test(n)) return false;
  if (/\bnao\s+(?:quero|prefiro|prefere)\s+(?:pedir\s+|fazer\s+|montar\s+)?por aqui\b/.test(n)) return false;
  return /\b(?:prefir\w*|prefer\w*|quero|pode(?:\s+ser)?|melhor|faz|fazer|monta|montar|vou)\b/.test(n);
}
/** As campanhas antigas não podem mais agendar lembretes; somente a abertura única faz isso. */
export const isMenuCardMessage = (text: string) => text === FIRST_CONTACT_MESSAGE;

const brl = (price: number) => price.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const MARMITA_PRICE_KEYWORDS = ['valor', 'preço', 'quanto custa', 'quanto é', 'qual o valor', 'qual o preço', 'quanto tá a marmita', 'quanto fica com a entrega'] as const;
export function isMarmitaPriceQuestion(text: string): boolean {
  const n = norm(text).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  return MARMITA_PRICE_KEYWORDS.some(keyword => norm(keyword) === n)
    || /\b(?:preco|valor|quanto (?:custa|e|fica|sai|ta))\b/.test(n) && /\b(?:marmit\w*|quentinh\w*|almoco|hoje)\b/.test(n);
}
export const marmitaPriceMessage = (b: Business, price: number) => `Nossa marmita com churrasco está saindo por apenas *${brl(price).replace(/\u00a0/g, ' ')}${b.freeDelivery ? ', com ENTREGA GRÁTIS para qualquer bairro de Eunápolis' : ''}!* 😍\n\nQuantas marmitas vamos preparar para você?`;
const promotionMessage = (b: Business, price: number) => `Nossa marmita está em promoção por apenas ${brl(price)}${b.freeDelivery ? ', com FRETE GRÁTIS para qualquer lugar de Eunápolis' : ''}!`;
const menuMessage = (b: Business) => `Hoje de cardápio temos:\n\n${b.lunchMenu}\n\nTudo preparado com muito carinho!`;
const orderPrompt = 'Vamos adiantar seu pedido?\n\nMe fala quantas marmitas você deseja e o endereço onde devemos entregar.\n\nAssim já podemos organizar tudo para você!';

/** Compatibilidade com a apresentação antiga, usada também como marca de deduplicação. */
export function earlyLunchMessage(b: Business, price: number): string {
  return earlyLunchMessages(b, price).join('\n\n');
}

/** Abertura das 06h às 10h, dividida em mensagens com disponibilidade real. */
export function earlyLunchMessages(b: Business, price: number): string[] {
  return [
    GREETING_MESSAGE,
    `${promotionMessage(b, price)}${b.highDemand ? '\n\nTemos pedidos limitados devido à alta demanda, então é melhor garantir a sua mais cedo, antes que acabe!' : ''}`,
    menuMessage(b),
    orderPrompt,
  ];
}

/** Abertura depois das 10h; não afirma escassez quando a opção está desativada. */
export function regularLunchMessages(b: Business, price: number): string[] {
  return [
    GREETING_MESSAGE,
    promotionMessage(b, price),
    ...(b.highDemand ? ['Hoje estamos tendo bastante pedidos e nossa cozinha está com uma movimentação muito grande.\n\nEstamos trabalhando com quantidade limitada, conforme a disponibilidade!'] : []),
    menuMessage(b),
    orderPrompt,
  ];
}

export const isEarlyLunch = (now = new Date()): boolean => {
  const time = spHM(now);
  return time >= '06:00' && time < '10:00';
};
export const lunchMenuOpen = (now = new Date()): boolean => {
  const time = spHM(now);
  return time >= '06:00' && time < '15:30';
};

export type BotWindow = 'lunch' | 'afterLunch' | 'night' | 'closed';
const spHM = (now: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
/** 06:00–15:30 pedidos de marmita · noite a partir das 16:00 · encerramento às 23:30. */
export function botWindow(now = new Date()): BotWindow {
  const t = spHM(now);
  if (t >= '06:00' && t < '15:30') return 'lunch';
  if (t >= '15:30' && t < '16:00') return 'afterLunch';
  if (t >= '16:00' && t < '23:30') return 'night';
  return 'closed';
}
/** Início (ISO) do período atual, para não repetir a mesma mensagem fixa no mesmo período. */
export function windowStart(now = new Date()): string {
  const w = botWindow(now); const t = spHM(now);
  const dayStart = (d: Date) => { const s = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d); return new Date(`${s}T00:00:00-03:00`).getTime(); };
  const base = dayStart(now);
  const at = (hm: string, offsetDays = 0) => new Date(base + offsetDays * 86400000 + (Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3))) * 60000).toISOString();
  if (w === 'lunch') return at('06:00');
  if (w === 'afterLunch') return at('15:30');
  if (w === 'night') return at('16:00');
  return t >= '23:30' ? at('23:30') : at('23:30', -1);
}

/** Respostas predefinidas para dúvidas conhecidas; outras perguntas seguem para atendente. */
export function faqReply(text: string, b: Business, price: number, now = new Date()): string | null {
  const n = norm(text);
  const win = botWindow(now);
  if (isDeliveryTimeQuestion(text)) return DELIVERY_TIME_MESSAGE;
  if (win === 'lunch' && isMarmitaPriceQuestion(text)) return marmitaPriceMessage(b, price);
  if (/horario de saida|que horas.*(saem|sai)|comecam a sair|pedidos saem/.test(n)) return win === 'lunch' ? 'Nossos pedidos começam a sair a partir das 11:00.' : 'O prazo estimado de entrega é de 30 a 45 minutos após a saída do pedido para entrega.';
  if (isDeliveryQuestion(text)) return b.freeDelivery ? FREE_DELIVERY_MESSAGE : null;
  if (/horario noturno|horario da noite|que horas.*(preparo|noite)|preparos comecam/.test(n)) return nightHoursReply(now);
  if (/ainda.*(aceita|aceitando)|aceita pedido|estao aceitando/.test(n)) {
    if (win === 'lunch') return 'Sim! Estamos recebendo pedidos de marmitas até as 15:30, conforme a disponibilidade da cozinha.';
    if (win === 'night') return 'Sim! O atendimento da noite segue até as 23:30, conforme a disponibilidade da cozinha.';
    return null;
  }
  if (/cardapio|menu|o que tem|o que voces tem|o que vcs tem/.test(n)) {
    if (win === 'lunch' && lunchMenuOpen(now)) return `Hoje temos ${b.lunchMenu}.`;
    if (win === 'night') return nightHoursReply(now);
    if (win === 'afterLunch') return LUNCH_CLOSED_MESSAGE;
  }
  return null;
}

const cap = (t: string) => t.trim().toLowerCase().split(/\s+/).map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const WORDS: Record<string, number> = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10 };
export type Parsed = { draft: ConversationDraft; extracted: boolean; confirms: boolean; wantsHuman: boolean; greeting: boolean; thanks: boolean };
export type RulebotMessage = { direction: string; body: string | null; kind: string; wa_message_id: string | null; created_at: string };
/** Lê só a sequência atual: mensagens antigas não podem sobrescrever uma correção posterior. */
export function recentInboundChunks(messages: RulebotMessage[], currentId: string | undefined, since: string) {
  const current = messages.find(m => m.wa_message_id === currentId);
  const lastOut = messages.filter(m => m.direction === 'out' && (!current || m.created_at < current.created_at)).at(-1);
  const sinceMs = Date.parse(since);
  const chunks = messages.filter(m => m.direction === 'in' && m.kind === 'text' && Date.parse(m.created_at) >= sinceMs && (!lastOut || m.created_at > lastOut.created_at))
    .flatMap(m => (m.body ?? '').split(/\n+/)).map(s => s.trim()).filter(Boolean);
  return chunks.length ? chunks : current?.kind === 'text' ? (current.body ?? '').split(/\n+/).map(s => s.trim()).filter(Boolean) : [];
}

/** Extrai quantidade, nome, endereço e pagamento por palavras-chave/regex, preservando dados anteriores. */
export function ruleParse(text: string, prev: ConversationDraft, lunchProductId: string, missing: string[]): Parsed {
  const raw = text.trim(); const n = norm(raw);
  const d: ConversationDraft = { ...prev, items: prev.items.map(i => ({ ...i })), address: { ...prev.address } };
  if (isPromotionChoice(raw)) return { draft: d, extracted: false, confirms: false, wantsHuman: false, greeting: false, thanks: false };
  let extracted = false;
  const simple = n.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  const greeting = /^(?:(?:oi+|ola|opa|e ai|eai)(?: tudo bem)?|(?:(?:oi+|ola|opa) )?(?:bom dia|boa tarde|boa noite)(?: tudo bem)?)$/.test(simple);
  const thanks = /^(obrigad[oa]|obg|valeu|vlw|brigad[oa])( .*)?$/.test(simple);
  const wantsHuman = /\b(atendente|humano|falar com (alguem|uma pessoa|o dono|a dona)|reclama|reclamacao|cancelar|cancela|divergencia|pedido errado|problema com (pagamento|entrega)|nao recebi|atrasado)\b/.test(n);
  const confirms = /^(sim|s|isso|isso mesmo|pode|pode sim|pode confirmar|confirmo|confirma|confirmado|correto|certo|ta certo|tudo certo|esta certo|perfeito|ok|okay|beleza|blz|positivo|fechado|pode mandar)$/.test(simple);
  let qty: number | null = null;
  const m1 = /(\d{1,2})\s*(?:x\s*)?(?:marmit|quentinh|unidade)/.exec(n) ?? /\bquero\s+(\d{1,2})\b/.exec(n);
  const m2 = /\b(um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+(?:marmit|quentinh)/.exec(n);
  if (m1) qty = Number(m1[1]); else if (m2) qty = WORDS[m2[1] ?? ''] ?? null;
  else if (missing.includes('itens e quantidades')) {
    const q = /\b(?:quero|querer|seria|somente|so|apenas|manda|pode ser|vou de|sao|serao)\s+(?:somente\s+|so\s+|apenas\s+)?(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)\b/.exec(simple)
      ?? /^(?:so |somente |apenas )?(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez)(?: so| somente| apenas| por favor| pfv)?$/.exec(simple);
    if (q?.[1]) qty = /^\d+$/.test(q[1]) ? Number(q[1]) : WORDS[q[1]] ?? null;
  }
  if (qty === null && /^\d{1,2}$/.test(simple) && missing.includes('itens e quantidades')) qty = Number(simple);
  else if (/^(uma|duas|tres|quatro|cinco)$/.test(simple) && missing.includes('itens e quantidades')) qty = WORDS[simple] ?? null;
  if (qty && qty > 0 && qty <= 50 && lunchProductId) { d.items = [{ productId: lunchProductId, qty, note: '' }]; extracted = true; }
  if (/\bpix\b/.test(n)) d.payment = 'Pix';
  else if (/cart[a-z]*|credito|debito|maquin/.test(n) && /cartao|credito|debito|maquin/.test(n)) d.payment = 'Cartão';
  else if (/dinheiro|especie/.test(n)) d.payment = 'Dinheiro';
  if (d.payment !== prev.payment) extracted = true;
  if (d.payment === 'Dinheiro') {
    const tr = /troco\s*(?:pra|para|de)?\s*(?:r\$\s*)?(\d{1,4})/.exec(n);
    if (tr) { d.cashFor = Number(tr[1]); extracted = true; }
    else if (/sem troco|nao precis|nao vou precisar|trocado|valor certo|dinheiro certo/.test(n)) { d.cashFor = 0; extracted = true; }
    else if (missing.includes('troco (ou sem troco)') && /^(?:r\$\s*)?(\d{1,4})(?:,00)?$/.test(simple)) { d.cashFor = Number(simple.replace(/\D/g, '')); extracted = true; }
    else if (missing.includes('troco (ou sem troco)') && /^(nao|n)$/.test(simple)) { d.cashFor = 0; extracted = true; }
  }
  const nm = /(?:meu nome [eé]|meu nome eh|me chamo|nome:|aqui [eé] (?:o|a))\s+([a-zà-ú]+(?:\s+[a-zà-ú]+){0,3})/i.exec(raw.normalize('NFC'));
  const stop = /\s+(?:e|moro|vou|pago|quero|rua|av|avenida|no|na|pix|cart[aã]o|dinheiro)\b.*$/i;
  if (nm?.[1]) { const v = nm[1].replace(stop, '').trim(); if (validCustomerName(v)) { d.customer = cap(v); extracted = true; } }
  const reference = /(?:ponto de refer[eê]ncia|refer[eê]ncia)\s*:?\s*([^\n,;]+)/i.exec(raw);
  const refPhrase = reference ? null : /\b(?:quase\s+)?(?:em\s+frente\s+(?:a|à|ao|da|do)|ao\s+lado\s+(?:de|do|da)|perto\s+(?:de|do|da)|pr[oó]ximo\s+(?:a|à|ao|de|do|da)|atr[aá]s\s+(?:de|do|da))\b/i.exec(raw);
  // Endereço antes da referência ("Rua X, 225 Centauro, atrás da Prime Fit"): lê a rua e guarda só o trecho final como referência.
  const STREET = '(?:rua|r\\.?|av\\.?|avenida|caminho|travessa|tv\\.?|alameda|estrada|rodovia|loteamento|condominio|condomínio|praça|praca|br[-\\s]?\\d{2,3})';
  const addrBeforeRef = refPhrase && refPhrase.index > 0 && new RegExp(`\\b${STREET}\\s+[a-zà-ú0-9]`, 'i').test(raw.slice(0, refPhrase.index));
  const locationReference = !!refPhrase && !addrBeforeRef;
  const addrText = addrBeforeRef && refPhrase ? raw.slice(0, refPhrase.index).replace(/[\s,;\-–]+$/, '') : raw;
  if (reference?.[1]) { d.address.reference = reference[1].trim(); extracted = true; }
  else if (addrBeforeRef && refPhrase) { d.address.reference = raw.slice(refPhrase.index, refPhrase.index + 300).trim(); extracted = true; }
  else if (locationReference) { d.address.reference = raw.slice(0, 300); extracted = true; }
  const NUMW = '(\\d{1,5}[a-z]?|um|uma|dois|duas|tres|três|quatro|cinco|seis|sete|oito|nove|dez)';
  const houseNum = (v: string) => /^\d/.test(v) ? v : String(WORDS[norm(v)] ?? '');
  const addr = locationReference ? null : /\b(rua|r\.|r(?=\s+[a-zà-ú]{3})|av\.?|avenida|caminho|travessa|tv\.?|alameda|estrada|rodovia|loteamento|condominio|condomínio|praça|praca|br[-\s]?\d{2,3})\s+([^\n]+)/i.exec(addrText.replace(/\s*\n\s*/g, ' '));
  if (addr) {
    const rest = `${addr[1]} ${addr[2]}`.replace(/\s*,?\s*(?:vou pagar|pago|pagamento|meu nome|me chamo|no pix|pix|cart[aã]o|dinheiro|ponto de refer[eê]ncia|refer[eê]ncia)\b.*$/i, '').trim();
    let bairro = /bairro:?\s*(?:(?:e|é|eh)\s+)?([^,.\n]+)/i.exec(rest) ?? /bairro:?\s*(?:(?:e|é|eh)\s+)?([^,.\n]+)/i.exec(raw);
    // Business names after a labelled neighborhood belong to the delivery reference.
    const businessAfterNeighborhood = bairro?.[1] ? /\s+([a-zà-ú0-9'-]+\s+(?:consultoria|contabilidade|advocacia))$/i.exec(bairro[1].trim()) : null;
    if (bairro?.[1] && businessAfterNeighborhood?.[1]) {
      bairro[1] = bairro[1].trim().slice(0, businessAfterNeighborhood.index).trim();
      d.address.reference = [businessAfterNeighborhood[1], d.address.reference].filter(Boolean).join(' ').slice(0, 300);
    }
    const cleaned = rest.replace(/[,\-–]?\s*bairro:?\s*[^,.\n]+/i, '').trim();
    const explicit = new RegExp(`(?:n[º°o.]?|casa|numero|número)\\s*${NUMW}\\b`, 'i').exec(cleaned);
    const comma = /,\s*(?:n[º°o.]?\s*|numero\s*|número\s*)?(\d{1,5}[a-z]?)\b/i.exec(cleaned);
    const digits = [...cleaned.matchAll(/\b(\d{1,5}[a-z]?)\b/gi)];
    const last = digits.at(-1);
    const numberedPath = /^(?:caminho\s+\d{1,5}[a-z]?|br[-\s]?\d{2,3})$/i.test(cleaned);
    const numberedStreet = !explicit && !comma && digits.length === 1 && last && new RegExp(`^(?:rua|r\\.|av\\.?|avenida|caminho|travessa|tv\\.?)\\s*${last[0]}\\s+(?:de|da|do|dos|das)\\b`, 'i').test(cleaned);
    const num = explicit ?? comma ?? (numberedStreet || numberedPath ? null : last);
    let street = cleaned;
    if (num?.[1]) {
      d.address.number = houseNum(num[1]);
      street = cleaned.slice(0, num.index).replace(/[\s,]+$/, '');
    } else if (/\b(s\/n|sn|sem numero|sem número|n[aã]o tem n[uú]mero)\b/i.test(cleaned)) d.address.number = 'S/N';
    if (missing.includes('nome') && !validCustomerName(d.customer)) {
      const lead = addrText.slice(0, addr.index).trim().replace(/[,\-–]+$/, '').trim();
      if (/^[a-zà-ú]+(?:\s+[a-zà-ú]+){0,3}$/i.test(lead) && validCustomerName(lead)) d.customer = cap(lead);
    }
    d.address.street = street.replace(/[\s,\-–]+$/, '').slice(0, 200);
    const trailing = num?.[1] ? cleaned.slice((num.index ?? 0) + num[0].length).replace(/^[\s,\-–]+/, '').split(/[,.\n]/)[0]?.trim() : '';
    const neighborhood = bairro?.[1]?.trim() || trailing || '';
    if (neighborhood && (bairro?.[1] || validAddressField('neighborhood', neighborhood, d))) d.address.neighborhood = neighborhood;
    d.type = 'Delivery'; extracted = true;
  } else {
    const bairro = /bairro:?\s*(?:(?:e|é|eh)\s+)?([^,.\n]+)/i.exec(raw) ?? /^(?:no|na)\s+([a-zà-ú][a-zà-ú .'-]{1,58})$/i.exec(raw);
    if (bairro?.[1]) { d.address.neighborhood = bairro[1].replace(/\s+e\s+o\s+n[úu]mero\b.*$/i, '').trim().replace(/^bairro\s+/i, ''); d.type = 'Delivery'; extracted = true; }
  }
  const correctedNumber = /\bo n[úu]mero (?:[ée]|eh)\s*(\d{1,5}[a-z]?)\b/i.exec(raw);
  if (correctedNumber?.[1]) { d.address.number = correctedNumber[1]; extracted = true; }
  if (/\b(retirar|retiro|vou buscar|buscar ai|buscar a[ií]|retirada)\b/.test(n)) { d.type = 'Retirada'; extracted = true; }
  if (!extracted && !confirms && !greeting && !thanks) {
    const hn = new RegExp(`^(?:casa|n|no|numero|e|e o)?\\s*${NUMW}$`).exec(simple);
    if (missing.includes('número') && /\b(sem numero|nao tem numero|nao possui numero|s n|sn)\b/.test(simple)) { d.address.number = 'S/N'; extracted = true; }
    else if (missing.includes('número') && hn?.[1] && houseNum(hn[1])) { d.address.number = houseNum(hn[1]); extracted = true; }
    else if (missing.includes('número') && /^(?:n[º°o.]?\s*)?(\d{1,5}[a-z]?)$/i.test(simple)) { d.address.number = simple.replace(/\D+$/, '').replace(/^\D+/, ''); extracted = true; }
    else if (missing.includes('bairro') && !missing.includes('rua') && !missing.includes('número') && /^[a-zà-ú0-9 .'-]{2,60}$/i.test(raw) && !/\d{3,}/.test(raw)) {
      const neighborhood = raw.replace(/^(?:bairro|no|na)\s+/i, '').trim();
      if (validAddressField('neighborhood', neighborhood, d)) { d.address.neighborhood = neighborhood; extracted = true; }
    }
    else if (missing.includes('nome') && !validCustomerName(d.customer) && /^[a-zà-ú]+(?:\s+[a-zà-ú]+){0,3}$/i.test(raw) && validCustomerName(raw)) { d.customer = cap(raw); extracted = true; }
  }
  if (d.address.street || d.address.neighborhood) { d.type = d.type ?? 'Delivery'; d.address.city = 'Eunápolis'; }
  return { draft: d, extracted, confirms, wantsHuman, greeting, thanks };
}
