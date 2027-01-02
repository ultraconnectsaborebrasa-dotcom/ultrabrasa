export type CatalogProduct = {
  id: string; name: string; category: string; price: number; regularPrice?: number | null; available: boolean;
  description: string; image: string | null; illustrative: boolean; featured: boolean; sort: number;
};
export type DailyOfferConfig = {
  productId: string; title: string; description: string; accompaniments: string[]; active: boolean;
};
export type DailyOffer = DailyOfferConfig & {
  name: string; price: number; regularPrice?: number | null; stock: number | null; minStock: number; available: boolean; image: string | null;
};
export type CatalogSettings = {
  lunchStart?: string; lunchEnd?: string; nightStart?: string; nightEnd?: string;
  deliveryStart?: string; preparationStart?: string; freeDeliveryEunapolis?: boolean;
  dailyOffer?: DailyOfferConfig;
};
export type PublicCatalog = { stockExhausted: boolean; settings: CatalogSettings | null; products: CatalogProduct[]; dailyOffer: DailyOffer | null };

export const DEFAULT_DAILY_OFFER: DailyOfferConfig = {
  productId: 'product-marmita-completa', title: 'Cardápio de hoje',
  description: 'Churrasco, carne assada e linguiça de frango',
  accompaniments: ['Arroz', 'Farofa de feijão', 'Macarrão', 'Salada'], active: true,
};

export type DailyOfferState = 'available' | 'inactive' | 'sold-out' | 'unavailable' | 'closed';
export function dailyOfferState(offer: DailyOffer, scheduled: boolean, stockExhausted = false): DailyOfferState {
  if (stockExhausted) return 'unavailable';
  if (!offer.active) return 'inactive';
  if (offer.stock === 0) return 'sold-out';
  if (!offer.available) return 'unavailable';
  if (!scheduled) return 'closed';
  return 'available';
}
export const dailyOfferHasLowStock = (offer: DailyOffer) => offer.stock !== null && offer.stock > 0 && offer.stock <= offer.minStock;

export const CATEGORY_ORDER = ['Marmitas', 'Combos', 'Hambúrgueres', 'Espetinhos', 'Acompanhamentos', 'Porções', 'Salgados', 'Lanches', 'Bebidas'];

export function normalizeCategory(c: string) {
  const t = c.trim();
  const normalized = t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (normalized === 'hamburguer' || normalized === 'hamburgueres') return 'Hambúrgueres';
  const hit = CATEGORY_ORDER.find((x) => x.toLowerCase() === t.toLowerCase());
  return hit ?? (t.charAt(0).toUpperCase() + t.slice(1));
}

/** Public presentation only: keep the original product and its ordering/fiscal category intact. */
export function catalogDisplayCategory(product: Pick<CatalogProduct, 'category' | 'name'>) {
  const category = normalizeCategory(product.category);
  if (category === 'Marmitas') return category;
  const name = product.name.trim();
  if (/^combos?$/i.test(category) || /^combos?\b/i.test(name) || /^ultra\s*kids$/i.test(name)) return 'Combos';
  return category;
}

/** Groups products by display category, keeping only categories with products, in menu order. */
export function groupCatalog(products: CatalogProduct[]) {
  const map = new Map<string, CatalogProduct[]>();
  for (const p of products) {
    const c = catalogDisplayCategory(p);
    map.set(c, [...(map.get(c) ?? []), p]);
  }
  const rank = (c: string) => { const i = CATEGORY_ORDER.indexOf(c); return i < 0 ? 99 : i; };
  return [...map.entries()].sort((a, b) => rank(a[0]) - rank(b[0]));
}


/** Minutes since midnight in America/Bahia. */
export function bahiaMinutes(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bahia', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0) % 24;
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

export type Period = 'lunch' | 'night' | 'closed';
/** Editorial emphasis is independent from checkout opening hours. */
export function catalogSpotlight(now: Date | null): 'lunch' | 'burgers' | 'general' {
  if (!now) return 'general';
  const minutes = bahiaMinutes(now);
  if (minutes >= 6 * 60 && minutes < 15 * 60 + 30) return 'lunch';
  return minutes >= 15 * 60 + 30 ? 'burgers' : 'general';
}

export function catalogEditorialProducts(products: CatalogProduct[], now: Date | null) {
  const spotlight = catalogSpotlight(now);
  const category = spotlight === 'lunch' ? 'Marmitas' : spotlight === 'burgers' ? 'Hambúrgueres' : null;
  return products.filter(product => normalizeCategory(product.category) !== 'Bebidas'
    && (normalizeCategory(product.category) !== 'Marmitas' || spotlight === 'lunch') && product.available)
    .map((product, index) => ({ product, index }))
    .sort((a, b) => {
      const score = (product: CatalogProduct) => Number(normalizeCategory(product.category) === category) * 16
        + Number(Boolean(product.image)) * 4
        + Number(Boolean(product.image?.includes('/api/public/catalog-photo/') || product.image?.includes('/__l5e/'))) * 2
        + Number(product.featured);
      return score(b.product) - score(a.product) || a.index - b.index;
    }).map(({ product }) => product).slice(0, 4);
}

export function currentPeriod(s: CatalogSettings | null, now = new Date()): Period {
  const t = bahiaMinutes(now);
  if (t >= 6 * 60 && t < 15 * 60 + 30) return 'lunch';
  const ns = 16 * 60, ne = 23 * 60 + 30;
  if (ns <= ne ? t >= ns && t < ne : t >= ns || t < ne) return 'night';
  return 'closed';
}

export function catalogScheduleAvailable(category: string, s: CatalogSettings | null, now = new Date()) {
  const c = normalizeCategory(category);
  const t = bahiaMinutes(now);
  if (c === 'Marmitas') return t >= 6 * 60 && t < 15 * 60 + 30;
  if (['Hambúrgueres', 'Espetinhos', 'Acompanhamentos'].includes(c)) return t >= 16 * 60 && t < 23 * 60 + 30;
  return true;
}

/** Marmitas não aparecem no cardápio fora do almoço; os demais produtos continuam visíveis. */
export function catalogGroupsForDisplay(products: CatalogProduct[], s: CatalogSettings | null, now: Date | null) {
  return groupCatalog(products).filter(([category]) => normalizeCategory(category) !== 'Marmitas'
    || (now !== null && catalogScheduleAvailable('Marmitas', s, now)));
}

export const catalogPreparationMinutes = () => 18 * 60;

export const HIGHLIGHT: Record<Exclude<Period, 'closed'>, string[]> = {
  lunch: ['Marmitas'],
  night: ['Combos', 'Hambúrgueres', 'Espetinhos'],
};

export const STORE_WHATSAPP = '5573982423404';
export type PlacedCatalogOrder = { code: string; link: string; createdAt: number };

/** Previous-day receipts must not become today's checkout or resend shortcut. */
export function restorePlacedCatalogOrder(raw: string | null, now = new Date()): PlacedCatalogOrder | null {
  if (!raw) return null;
  try {
    const saved: unknown = JSON.parse(raw);
    if (!saved || typeof saved !== 'object' || !('code' in saved) || !('link' in saved) || !('createdAt' in saved)) return null;
    if (typeof saved.code !== 'string' || typeof saved.link !== 'string' || typeof saved.createdAt !== 'number' || !Number.isFinite(saved.createdAt)) return null;
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' });
    if (saved.createdAt > now.getTime() || day.format(new Date(saved.createdAt)) !== day.format(now)) return null;
    return { code: saved.code, link: saved.link, createdAt: saved.createdAt };
  } catch { return null; }
}
export type CartLine = { productId: string; name: string; price: number; qty: number; note: string };
/** Update only prospective cart lines; already registered orders keep their stored amounts. */
export function reconcileCatalogCart(cart: CartLine[], products: Pick<CatalogProduct, 'id' | 'name' | 'price'>[]): CartLine[] {
  let changed = false;
  const next = cart.map(line => {
    const product = products.find(p => p.id === line.productId);
    if (!product || (product.price === line.price && product.name === line.name)) return line;
    changed = true;
    return { ...line, name: product.name, price: product.price };
  });
  return changed ? next : cart;
}

/** The checkout RPC, not the browser's earlier quote, determines the stored order prices. */
export function confirmedCatalogCart(cart: CartLine[], summary: unknown): CartLine[] | null {
  if (!Array.isArray(summary) || summary.length !== cart.length) return null;
  if (!summary.every(row => row && typeof row.name === 'string' && Number.isFinite(row.price) && row.price > 0 && Number.isInteger(row.qty) && row.qty > 0)) return null;
  return cart.map((line, index) => ({...line, name: summary[index].name, price: summary[index].price, qty: summary[index].qty, note: typeof summary[index].note === 'string' ? summary[index].note : line.note}));
}
export type PaymentChoice = 'Pix' | 'Crédito' | 'Débito' | 'Dinheiro';
export type CheckoutForm = {
  customer: string; phone: string; type: 'Delivery' | 'Retirada';
  address: { street: string; number: string; neighborhood: string; complement: string; reference: string; notAtLocation?: boolean; latitude?: string; longitude?: string };
  requestedTime: string; payment: PaymentChoice | null; needChange: boolean; cashFor: string; note: string;
};

const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function hasCatalogLocation(address: CheckoutForm['address']): boolean {
  return !!address.latitude?.trim() && !!address.longitude?.trim() && Number.isFinite(Number(address.latitude)) && Number.isFinite(Number(address.longitude)) && Math.abs(Number(address.latitude)) <= 90 && Math.abs(Number(address.longitude)) <= 180;
}

/** Returns the first validation problem, or null when the checkout can be submitted. */
export function validateCheckout(f: CheckoutForm, cart: CartLine[]): string | null {
  if (!cart.length) return 'Adicione itens ao carrinho';
  if (f.customer.trim().length < 2) return 'Informe seu nome';
  const d = f.phone.replace(/\D/g, '');
  if (!(d.length === 10 || d.length === 11 || /^55\d{10,11}$/.test(d))) return 'Informe um WhatsApp válido com DDD';
  if (f.type === 'Delivery' && (!f.address.street.trim() || !f.address.number.trim() || !f.address.neighborhood.trim())) return 'Informe rua, número e bairro';
  if (!f.payment) return 'Escolha a forma de pagamento';
  if (f.type === 'Delivery' && !f.address.notAtLocation && !hasCatalogLocation(f.address)) return 'Ative a localização para enviar seu pedido de entrega';
  if (f.payment === 'Dinheiro' && f.needChange) {
    const c = Number(f.cashFor.replace(',', '.'));
    if (!(c > cartTotal(cart))) return 'Troco: informe um valor maior que o total';
  }
  return null;
}

export const cartTotal = (cart: CartLine[]) => cart.reduce((s, l) => s + l.price * l.qty, 0);

/** WhatsApp summary text. Payment is always reported as pending: choosing a method is not paying. */
export function buildOrderMessage(code: string, f: CheckoutForm, cart: CartLine[], channel: 'catalog' | 'daily-menu' = 'catalog') {
  const total = cartTotal(cart);
  const when = f.type === 'Delivery' ? 'na entrega' : 'na retirada';
  const lines = [
    `*Pedido ${code}* — ${channel === 'daily-menu' ? 'Marmita do Dia · Cardápio público' : 'Catálogo digital'}`,
    `Cliente: ${f.customer.trim()}`,
    `WhatsApp: ${f.phone.trim()}`,
    '',
    ...cart.map((l) => `${l.qty}x ${l.name} — ${money(l.price * l.qty)}${l.note ? `\n   Obs.: ${l.note}` : ''}`),
    '',
    f.type === 'Delivery' ? 'Entrega' : 'Retirada no local',
  ];
  if (f.type === 'Delivery') {
    const a = f.address;
    lines.push(`Endereço: ${a.street.trim()}, ${a.number.trim()}${a.complement.trim() ? ` — ${a.complement.trim()}` : ''}`, `Bairro: ${a.neighborhood.trim()} — Eunápolis`);
    if (a.notAtLocation) lines.push('Cliente não está no local da entrega · Endereço digitado, sem GPS.');
    if (a.reference.trim()) lines.push(`Referência: ${a.reference.trim()}`);
  }
  if (f.requestedTime.trim()) lines.push(`Horário solicitado: ${f.requestedTime.trim()}`);
  if (f.note.trim()) lines.push(`Observação: ${f.note.trim()}`);
  lines.push('', `Subtotal: ${money(total)}`, `Taxa de entrega: ${money(0)}`, `Desconto: ${money(0)}`, `*Total: ${money(total)}*`, '',
    `Pagamento: ${f.payment} — ${when}`, 'Situação do pagamento: pendente');
  if (f.payment === 'Dinheiro') lines.push(f.needChange ? `Troco para ${money(Number(f.cashFor.replace(',', '.')))}` : 'Sem troco');
  if ((f.payment === 'Crédito' || f.payment === 'Débito') && f.type === 'Delivery') lines.push('Levar maquininha');
  return lines.join('\n');
}

export const whatsappLink = (text: string) => `https://wa.me/${STORE_WHATSAPP}?text=${encodeURIComponent(text)}`;
