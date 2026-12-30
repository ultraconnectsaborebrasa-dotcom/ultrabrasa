import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { validateDelivery, type DeliveryInput } from "./delivery";
import type { KitchenIdentity } from './kitchen-number';

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  cost: number;
  stock: number | null; // null = sem controle
  minStock: number;
  favorite: boolean;
  active: boolean;
  upsell?: string[]; // ids sugeridos
};
export type CartItem = { uid: string; productId: string; name: string; price: number; qty: number; note: string };
export type OrderType = "Balcão" | "Mesa" | "Retirada" | "Delivery";
export type Payment = { method: string; amount: number; receiptId?: string; origin?: string; verification?: 'unverified'|'confirmed'|'bank_confirmed'; at?: number; by?: string; byName?: string; confirmedByName?: string };
export type OrderStatus = "aberta" | "cozinha" | "pronto" | "entrega" | "entregue" | "retirado" | "pago" | "cancelado";
export type Order = {
  id: string;
  kitchen?: KitchenIdentity | null;
  kitchenQrReleased?: boolean | null;
  number: number;
  type: OrderType;
  customer: string;
  items: CartItem[];
  note: string;
  discount: number; // valor
  fee: number; // taxa/entrega
  extraFee?: number;
  serviceFee: boolean;
  payments: Payment[];
  status: OrderStatus;
  createdAt: number;
  paidAt?: number | undefined;
  paymentStatus?: 'pago'|'pendente';
  delivery?: DeliveryInput | undefined;
  customerPhone?: string | undefined;
  invoice?: { requested?: boolean; document?: string; issued?: boolean; number?: string } | undefined;
  balanceDue?: number | null | undefined;
  refundDue?: number | null | undefined;
  sellerId?: string;
  sellerName?: string;
  cashierId?: string;
  paidBy?: string;
  paidByName?: string;
  serviceAmount?: number;
  tableNumber?: number | undefined;
  source?: 'mobile' | 'desktop' | 'catalog';
};
export type CashMove = { id: string; kind: "sangria" | "suprimento"; amount: number; reason: string; at: number };
export type Settings = {
  storeName: string;
  categories: string[];
  paymentMethods: string[];
  serviceFeePct: number;
  deliveryFee: number;
  dailyGoal: number;
  maxDiscountPct: number;
  autoServiceOnTable?: boolean;
  upsellEnabled?: boolean;
  kitchenWarningMinutes?: number;
  kitchenLateMinutes?: number;
  animationsEnabled?: boolean;
  compactCatalog?: boolean;
};
export type State = {
  products: Product[];
  orders: Order[];
  draft: { delivery?: DeliveryInput | undefined; customerPhone?: string | undefined; type: OrderType; customer: string; items: CartItem[]; note: string; discount: number; fee: number; serviceFee: boolean; tableNumber?: number | undefined; editingId?: string | undefined };
  cash: { open: boolean; openedAt?: number; initial: number; moves: CashMove[] };
  settings: Settings;
  nextNumber: number;
};

export const uid = () => Math.random().toString(36).slice(2, 10);
export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const p = (name: string, category: string, price: number, stock: number | null = null, cost = 0, minStock = 5): Product => ({
  id: `product-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name, category, price, cost: cost || Math.round(price * 0.4 * 100) / 100, stock, minStock, favorite: false, active: true,
});

function seed(): State {
  const products = [
    p("Espeto de carne", "Espetinhos", 8), p("Espeto de frango", "Espetinhos", 8), p("Espeto misto", "Espetinhos", 8),
    p("Espeto de coração", "Espetinhos", 8), p("Espeto de calabresa", "Espetinhos", 8), p("Queijo coalho", "Espetinhos", 9),
    p("Pão de alho", "Espetinhos", 5), p("Ultrasalada", "Hambúrgueres", 26.97), p("Hambúrguer", "Hambúrgueres", 22, 60),
    p("Feijão tropeiro", "Acompanhamentos", 6), p("Farofa de manteiga", "Acompanhamentos", 6), p("Arroz", "Acompanhamentos", 6),
    p("Vinagrete", "Acompanhamentos", 6), p("Aipim na manteiga", "Acompanhamentos", 6), p("Purê de aipim", "Acompanhamentos", 6),
    p("Suco de manga", "Bebidas", 8), p("Suco de goiaba", "Bebidas", 8), p("Suco de cajá", "Bebidas", 8), p("Suco de maracujá", "Bebidas", 8),
    p("Coxinha", "Salgados", 6, 15), p("Enroladinho", "Salgados", 6, 15), p("Bolinho de queijo", "Salgados", 6, 15), p("Empada", "Salgados", 6, 12),
    p("Sanduíche natural", "Lanches", 7, 9), p("Marmita completa", "Marmitas", 22), p("Água", "Bebidas", 3, 11),
    p("Coca-Cola 1 L", "Bebidas", 12, 6), p("Coca-Cola 350 ml", "Bebidas", 6, 24), p("Pepsi 1 L", "Bebidas", 12, 3),
    p("Guaraná 350 ml", "Bebidas", 6, 9), p("H2O limão 500 ml", "Bebidas", 7, 4),
  ];
  const byName = (n: string) => products.find((x) => x.name === n)?.id ?? '';
  ["Espeto de carne", "Espeto misto", "Coca-Cola 350 ml", "Hambúrguer", "Feijão tropeiro"].forEach((n) => { const product = products.find((x) => x.name === n); if (product) product.favorite = true; });
  // Upsell: espetos → acompanhamentos + bebida; hambúrguer → bebida
  products.filter((x) => x.category === "Espetinhos").forEach((x) => (x.upsell = [byName("Farofa de manteiga"), byName("Vinagrete"), byName("Coca-Cola 350 ml")]));
  products.filter((x) => x.category === "Hambúrgueres").forEach((x) => (x.upsell = [byName("Coca-Cola 350 ml"), byName("Suco de maracujá"), byName("Aipim na manteiga")]));
  products.filter((x) => x.category === "Salgados").forEach((x) => (x.upsell = [byName("Guaraná 350 ml"), byName("Suco de cajá")]));
  return {
    products,
    orders: [],
    draft: emptyDraft(),
    cash: { open: false, initial: 0, moves: [] },
    settings: {
      storeName: "Ultraconnect",
      categories: ["Espetinhos", "Hambúrgueres", "Salgados", "Lanches", "Marmitas", "Acompanhamentos", "Bebidas"],
      paymentMethods: ["Pix", "Dinheiro", "Crédito", "Débito", "Vale-refeição"],
      serviceFeePct: 10,
      deliveryFee: 5,
      dailyGoal: 1500,
      maxDiscountPct: 15,
    },
    nextNumber: 1,
  };
}
export function emptyDraft(): State["draft"] {
  return { type: "Balcão", customer: "", items: [], note: "", discount: 0, fee: 0, serviceFee: false };
}

const KEY = "ultrabrasa-pdv-v2";
let state: State = seed();
let hydrated = false;
const listeners = new Set<() => void>();
let persistence: ((s: State) => Promise<void>) | null = null;
let saving = false;
export const isSaving = () => saving;
export function subscribeState(listener:()=>void) { listeners.add(listener); return ()=>{listeners.delete(listener);}; }
export function configurePersistence(save: typeof persistence) { persistence = save; }
function normalizeState(next: State): State {
  if (!Array.isArray(next.products)) return { ...next, products: [] };
  const products = next.products.filter((product) => product !== null && typeof product === 'object' && typeof product.id === 'string' && typeof product.name === 'string');
  return products.length === next.products.length ? next : { ...next, products };
}
export function replaceState(next: State) { state = normalizeState(next); listeners.forEach(l => l()); }
export function useSaving() { return useSyncExternalStore(l => { listeners.add(l); return () => listeners.delete(l); }, () => saving, () => false); }

export function hydrate() {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { if (!localStorage.getItem(`${KEY}-before-cloud`)) localStorage.setItem(`${KEY}-before-cloud`, raw); state = normalizeState({ ...seed(), ...JSON.parse(raw) }); }
  } catch {}
  listeners.forEach((l) => l());
}
export function setState(fn: (s: State) => State) {
  if (saving) { toast.warning('Aguarde o salvamento anterior.'); return; }
  const previous = state;
  state = normalizeState(fn(state));
  const sharedChanged = persistence && JSON.stringify({ ...previous, draft: undefined }) !== JSON.stringify({ ...state, draft: undefined });
  if (persistence && sharedChanged) {
    saving = true;
    void persistence(state).then(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} })
      .catch((e: unknown) => { state = previous; toast.error(e instanceof Error ? e.message : 'Não foi salvo. Recarregue e tente novamente.'); })
      .finally(() => { saving = false; listeners.forEach(l => l()); });
  } else if (!persistence) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} }
  listeners.forEach((l) => l());
}
export function resetAll() { setState(() => seed()); }
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => sel(state),
    () => sel(state),
  );
}
export const getState = () => state;

// ---- cálculos (puros, testáveis)
export const subtotal = (items: CartItem[]) => items.reduce((a, i) => a + i.price * i.qty, 0);
export function totals(o: { items: CartItem[]; discount: number; fee: number; serviceFee: boolean }, serviceFeePct: number) {
  const sub = subtotal(o.items);
  const service = o.serviceFee ? Math.round(sub * serviceFeePct) / 100 : 0;
  const total = Math.max(0, sub - o.discount + o.fee + service);
  return { sub, service, total };
}
export const paid = (o: Order) => o.payments.reduce((a, p) => a + (p.verification==='unverified'?0:p.amount), 0);

// Draft-only mutations never serialize or compare the shared order history.
function setLocalDraft(fn:(s:State)=>State['draft']){
  if(saving){toast.warning('Aguarde o salvamento anterior.');return;}
  state={...state,draft:fn(state)};
  if(!persistence){try{localStorage.setItem(KEY,JSON.stringify(state));}catch{}}
  listeners.forEach(l=>l());
}

// ---- ações do rascunho
export function addToDraft(prod: Product) {
  setLocalDraft((s) => {
    const items = s.draft.items.map(i => ({...i}));
    // A new item must use the current sale price even if a previously quoted line exists.
    const ex = items.find((i) => i.productId === prod.id && i.price === prod.price && !i.note);
    if (ex) ex.qty += 1;
    else items.push({ uid: uid(), productId: prod.id, name: prod.name, price: prod.price, qty: 1, note: "" });
    return { ...s.draft, items: items.map((i) => ({ ...i })) };
  });
}
export function updateDraft(patch: Partial<State["draft"]>) {
  setLocalDraft((s) => {
    const d = { ...s.draft, ...patch };
    if (patch.type) {
      d.fee = 0;
      if (d.delivery) d.delivery = { ...d.delivery, chargeDeliveryFee: false };
      d.serviceFee = patch.type === "Mesa" && s.settings.autoServiceOnTable !== false;
    }
    return d;
  });
}
export function setItem(uidv: string, patch: Partial<CartItem>) {
  setLocalDraft((s) => ({ ...s.draft, items: s.draft.items.map((i) => (i.uid === uidv ? { ...i, ...patch } : i)).filter((i) => i.qty > 0) }));
}

function applyStock(s: State, items: CartItem[], dir: -1 | 1): Product[] {
  return s.products.map((pr) => {
    if (pr.stock === null) return pr;
    const q = items.filter((i) => i.productId === pr.id).reduce((a, i) => a + i.qty, 0);
    return q ? { ...pr, stock: Math.max(0, pr.stock + dir * q) } : pr;
  });
}

/** Salva o rascunho como pedido na etapa informada. Retorna o pedido. */
export function commitDraft(status: "cozinha" | "pronto" | "pago", payments: Payment[] = []): Order | null {
  let created: Order | null = null;
  setState((s) => {
    if (!s.draft.items.length) return s;
    if (s.draft.type === "Delivery") { const error = validateDelivery(s.draft.delivery); if (error) { toast.error(error); return s; } }
    if (s.draft.type === 'Mesa' && ![1,2,3,4,5].includes(s.draft.tableNumber ?? 0)) { toast.error('Escolha uma das cinco mesas.'); return s; }
    const { editingId, ...draft } = s.draft;
    const d = { ...draft, delivery: draft.type === 'Delivery' ? draft.delivery : undefined };
    if (editingId) {
      const prev = s.orders.find((o) => o.id === editingId);
      if (prev) {
        if(prev.status==='cancelado')return s;
        if(status==='pago'&&prev.payments.some(p=>p.receiptId)){toast.error('Pedido já possui comprovante; use a conferência.');return s;}
        let products = applyStock(s, prev.items, 1);
        products = applyStock({ ...s, products }, d.items, -1);
        const upd: Order = { ...prev, ...d, serviceAmount: totals(d, s.settings.serviceFeePct).service, status, payments: status === "pago" ? payments : prev.payments, paidAt: status === "pago" ? Date.now() : prev.paidAt };
        created = upd;
        return { ...s, products, orders: s.orders.map((o) => (o.id === editingId ? upd : o)), draft: emptyDraft() };
      }
    }
    const order: Order = { id: uid(), number: s.nextNumber, ...d, source: typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop', serviceAmount: totals(d, s.settings.serviceFeePct).service, payments, status, createdAt: Date.now(), paidAt: status === "pago" ? Date.now() : undefined };
    created = order;
    return { ...s, products: applyStock(s, d.items, -1), orders: [order, ...s.orders], draft: emptyDraft(), nextNumber: s.nextNumber + 1 };
  });
  return created;
}
export function loadOrderToDraft(o: Order) {
  setLocalDraft(() => ({ delivery:o.delivery, customerPhone:o.customerPhone, type: o.type, tableNumber: o.tableNumber, customer: o.customer, items: o.items.map((i) => ({ ...i })), note: o.note, discount: o.discount, fee: o.fee, serviceFee: o.serviceFee, editingId: o.id }));
}
export function setOrderStatus(id: string, status: OrderStatus, payments?: Payment[]) {
  setState((s) => {
    const o = s.orders.find((x) => x.id === id);
    if (!o) return s;
    if (o.status === 'cancelado') return s;
    if(payments&&o.payments.some(p=>p.receiptId)){toast.error('Pedido já possui comprovante; use a conferência.');return s;}
    let products = s.products;
    if (status === "cancelado") products = applyStock(s, o.items, 1);
    return {
      ...s,
      products,
      orders: s.orders.map((x) => (x.id === id ? { ...x, status, payments: payments ?? x.payments, paidAt: status === "pago" ? Date.now() : x.paidAt } : x)),
    };
  });
}

/** Registra o recebimento sem mudar a etapa operacional do pedido. */
export function markPaid(id: string, payments: Payment[]) {
  setState((s) => {
    const o = s.orders.find((x) => x.id === id);
    if (!o || o.status === 'cancelado') return s;
    if (o.paymentStatus === 'pago' || o.payments.length > 0) { toast.error('Pagamento já registrado para este pedido.'); return s; }
    if (o.payments.some(p => p.receiptId)) { toast.error('Pedido já possui comprovante; use a conferência.'); return s; }
    return { ...s, orders: s.orders.map((x) => (x.id === id ? { ...x, paymentStatus: 'pago' as const, payments, paidAt: Date.now() } : x)) };
  });
}

export const isToday = (t: number) => new Date(t).toDateString() === new Date().toDateString();
