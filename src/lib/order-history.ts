/** Histórico completo de um pedido, devolvido pela busca protegida (administrador e caixa). */
export type HistoryPayment = { method: string; amount: number; at: number | null; byName: string | null; courierName: string | null; employeeName: string | null; origin: string | null; verification: string | null };
export type HistoryDeliveryEvent = { event: string; at: string; byName: string | null; fromCourier: string | null; toCourier: string | null; previousStatus: string | null; newStatus: string | null };
export type HistoryItem = { name: string; qty: number; price: number; note: string };
export type HistoryOrder = {
  id: string; number: number; kitchenNumber: number | null; kitchenShift: string | null; type: string; tableNumber: number | null;
  customer: string; customerPhone: string; status: string; paymentStatus: string | null; createdAt: number | null; paidAt: number | null;
  sellerName: string | null; source: string | null; note: string;
  address: { street?: string; number?: string; complement?: string; neighborhood?: string; reference?: string } | null;
  items: HistoryItem[]; discount: number; fee: number; extraFee: number; serviceAmount: number; total: number; balanceDue: number; refundDue: number;
  invoiceIssued: boolean; invoiceNumber: string | null; paidByName: string | null; payments: HistoryPayment[];
  cancel: { reason: string | null; at: number | null; byName: string | null; hadPayment: boolean } | null;
  edits: { at: number | null; byName: string | null; before: { name: string; qty: number }[] | null; after: { name: string; qty: number }[] | null }[];
  adjustments: { at: number | null; byName: string | null; discount: number; extra: number; oldDiscount: number; oldExtra: number }[];
  delivery: { status: string; courierName: string | null; departedAt: string | null; arrivedAt: string | null; deliveredAt: string | null; problem: string | null; customerPaidReportedAt: string | null; receiptAnswer: string | null; receiptAnsweredAt: string | null; events: HistoryDeliveryEvent[] } | null;
  receipts: { state: string; amount: number | null; receivedAt: string | null; reviewedAt: string | null; reviewedByName: string | null; events: { action: string; reason: string | null; byName: string | null; at: string }[] }[];
};
export type HistoryResult = { total: number; orders: HistoryOrder[] };
export type HistoryTone = 'neutral' | 'success' | 'danger' | 'warning' | 'info';
export type HistoryEvent = { at: number | null; title: string; by: string | null; detail: string; tone: HistoryTone };

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const millis = (value: string | number | null | undefined): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const time = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(time) ? time : null;
};

/** A busca aceita número de pedido com 1 dígito, telefone a partir de 4 dígitos e nome a partir de 2 letras. */
export function validHistoryQuery(raw: string): boolean {
  const query = raw.trim();
  if (!query || query.length > 80) return false;
  if (/^#?\s*\d{1,6}$/.test(query)) return true;
  if (/^[\d\s()+-]+$/.test(query)) return query.replace(/\D/g, '').length >= 4;
  return query.replace(/\s/g, '').length >= 2;
}

/** Pedido com o número exato pesquisado vem primeiro; os demais seguem do mais recente ao mais antigo. */
export function rankHistoryOrders(orders: HistoryOrder[], raw: string): HistoryOrder[] {
  const query = raw.trim();
  if (!/^#?\s*\d{1,6}$/.test(query)) return orders;
  const wanted = Number(query.replace(/\D/g, ''));
  const score = (order: HistoryOrder) => order.number === wanted ? 0 : order.kitchenNumber === wanted ? 1 : 2;
  return [...orders].sort((a, b) => score(a) - score(b));
}

export const HISTORY_STATUS: Record<string, { label: string; tone: HistoryTone }> = {
  aberta: { label: 'Aberta', tone: 'info' }, cozinha: { label: 'Na cozinha', tone: 'warning' }, pronto: { label: 'Pronto', tone: 'info' },
  entrega: { label: 'Saiu para entrega', tone: 'warning' }, entregue: { label: 'Entregue', tone: 'success' }, retirado: { label: 'Retirado', tone: 'success' },
  pago: { label: 'Finalizado', tone: 'success' }, cancelado: { label: 'Cancelado', tone: 'danger' },
};
export const sourceLabel = (source: string | null) => source === 'catalog' ? 'Cardápio digital' : source === 'mobile' ? 'Celular' : source === 'desktop' ? 'Computador' : 'Origem não registrada';

export function isPaid(order: HistoryOrder): boolean {
  return order.status !== 'cancelado' && (order.status === 'pago' || order.paymentStatus === 'pago');
}

/** Como a baixa foi feita: quem recebeu, por qual caminho e se o comprovante ainda não foi conferido. */
export function paymentHow(payment: HistoryPayment): string {
  const parts: string[] = [];
  if (payment.origin === 'employee_consumption' || payment.employeeName) parts.push(`Descontado de funcionário${payment.employeeName ? `: ${payment.employeeName}` : ''}`);
  else if (payment.courierName) parts.push(`Recebido pelo entregador ${payment.courierName}`);
  else parts.push('Recebido na loja');
  if (payment.verification === 'unverified') parts.push('comprovante não verificado');
  if (payment.verification === 'bank_confirmed') parts.push('conferido no banco');
  return parts.join(' · ');
}

function itemChanges(before: { name: string; qty: number }[] | null, after: { name: string; qty: number }[] | null): string {
  const totals = new Map<string, number>();
  for (const item of before ?? []) totals.set(item.name, (totals.get(item.name) ?? 0) - Number(item.qty));
  for (const item of after ?? []) totals.set(item.name, (totals.get(item.name) ?? 0) + Number(item.qty));
  const changes = [...totals].filter(([, diff]) => diff !== 0).map(([name, diff]) => `${diff > 0 ? '+' : '−'}${Math.abs(diff)} ${name}`);
  return changes.length ? changes.join(', ') : 'Dados do cliente, endereço ou observações alterados';
}

const DELIVERY_EVENTS: Record<string, (event: HistoryDeliveryEvent) => { title: string; detail: string } | null> = {
  assigned: event => ({ title: 'Entrega designada', detail: event.toCourier ? `Entregador: ${event.toCourier}` : '' }),
  transfer: event => ({ title: 'Entrega transferida', detail: [event.fromCourier && `de ${event.fromCourier}`, event.toCourier && `para ${event.toCourier}`].filter(Boolean).join(' ') }),
  departed: event => ({ title: 'Saiu para entrega', detail: event.toCourier ? `Entregador: ${event.toCourier}` : '' }),
  arrival: () => ({ title: 'Entregador chegou ao endereço', detail: '' }),
  assignment_released: () => ({ title: 'Entrega devolvida para designação', detail: '' }),
  shift_released: () => ({ title: 'Entrega liberada no fim do turno do entregador', detail: '' }),
  delivery_visibility_changed: event => event.previousStatus && event.newStatus && event.previousStatus !== event.newStatus ? { title: 'Etapa da entrega alterada', detail: `${event.previousStatus} → ${event.newStatus}` } : null,
};

/** Tudo o que aconteceu com o pedido, em ordem de horário; registros sem horário ficam no fim. */
export function orderTimeline(order: HistoryOrder): HistoryEvent[] {
  const events: HistoryEvent[] = [{ at: millis(order.createdAt), title: 'Pedido criado', by: order.sellerName, detail: sourceLabel(order.source), tone: 'info' }];
  for (const edit of order.edits) events.push({ at: millis(edit.at), title: 'Comanda editada', by: edit.byName, detail: itemChanges(edit.before, edit.after), tone: 'warning' });
  for (const change of order.adjustments) {
    const parts: string[] = [];
    if (change.discount !== change.oldDiscount) parts.push(`Desconto de ${money(change.oldDiscount)} para ${money(change.discount)}`);
    if (change.extra !== change.oldExtra) parts.push(`Acréscimo de ${money(change.oldExtra)} para ${money(change.extra)}`);
    events.push({ at: millis(change.at), title: 'Valor ajustado', by: change.byName, detail: parts.join(' · '), tone: 'warning' });
  }
  if (order.delivery) {
    for (const event of order.delivery.events) {
      const text = DELIVERY_EVENTS[event.event]?.(event);
      if (text) events.push({ at: millis(event.at), title: text.title, by: event.byName, detail: text.detail, tone: 'neutral' });
    }
    if (order.delivery.customerPaidReportedAt) events.push({ at: millis(order.delivery.customerPaidReportedAt), title: 'Entregador avisou que o cliente falou que pagou', by: order.delivery.courierName, detail: 'Aviso apenas: não é baixa', tone: 'warning' });
    if (order.delivery.deliveredAt) events.push({ at: millis(order.delivery.deliveredAt), title: 'Entrega concluída', by: order.delivery.courierName, detail: order.delivery.problem ? `Ocorrência: ${order.delivery.problem}` : '', tone: 'success' });
  }
  for (const receipt of order.receipts) for (const event of receipt.events) events.push({ at: millis(event.at), title: event.action, by: event.byName, detail: event.reason ?? '', tone: 'neutral' });
  for (const payment of order.payments) events.push({ at: millis(payment.at) ?? millis(order.paidAt), title: `Baixa · ${payment.method} · ${money(payment.amount)}`, by: payment.byName ?? order.paidByName, detail: paymentHow(payment), tone: 'success' });
  if (order.cancel) events.push({ at: millis(order.cancel.at), title: 'Pedido cancelado', by: order.cancel.byName, detail: [order.cancel.reason ? `Motivo: ${order.cancel.reason}` : 'Motivo não registrado', order.cancel.hadPayment ? 'tinha pagamento: conferir devolução' : ''].filter(Boolean).join(' · '), tone: 'danger' });
  return events.map((event, index) => ({ event, index })).sort((a, b) => (a.event.at ?? Infinity) - (b.event.at ?? Infinity) || a.index - b.index).map(entry => entry.event);
}
