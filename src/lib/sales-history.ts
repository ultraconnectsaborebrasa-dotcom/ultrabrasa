import { type Order } from './pdv-store';
import { isEmployeeConsumptionMethod } from './employee-consumption';
import { defaultCashierShift } from './cashier-session';

// Settlement of an order is not necessarily a cash receipt. Keep paid() for balances.
export const received = (o: Order) => o.payments.reduce((sum, p) => sum + (p.verification === 'unverified' || isEmployeeConsumptionMethod(p.method) ? 0 : p.amount), 0);
export const saleTime = (o: Order) => o.paidAt ?? o.createdAt;
export const paidSalesSince = (orders: Order[], since: number) => orders.filter(o => (o.status === 'pago' || o.paymentStatus === 'pago') && o.status !== 'cancelado' && saleTime(o) >= since);
export function filterSales(orders: Order[], from: string, to: string) {
  const start = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
  const end = to ? new Date(`${to}T00:00:00`).getTime() : Infinity;
  const until = Number.isFinite(end) ? new Date(end).setDate(new Date(end).getDate() + 1) : end;
  if (Number.isNaN(start) || Number.isNaN(until) || start >= until) return [];
  return orders.filter(o => (['pago', 'cancelado'].includes(o.status)||o.paymentStatus==='pago'||Number(o.balanceDue??0)>0) && saleTime(o) >= start && saleTime(o) < until).sort((a,b) => saleTime(b)-saleTime(a));
}
export function summarizeSales(orders: Order[]) {
  const sales = orders.filter(o => (o.status === 'pago'||o.paymentStatus==='pago')&&o.status!=='cancelado');
  const unverified = sales.reduce((n,o)=>n+o.payments.filter(p=>p.verification==='unverified').reduce((a,p)=>a+p.amount,0),0);
  const products = new Map<string,{id:string; name:string; qty:number; amount:number}>();
  const methods = new Map<string, number>();
  const days = new Map<string, {date:string; count:number; units:number; revenue:number}>();
  sales.forEach(o => o.items.forEach(i => {
    const row = products.get(i.productId) ?? {id:i.productId,name:i.name,qty:0,amount:0};
    row.qty += i.qty; row.amount += i.qty*i.price; products.set(i.productId,row);
  }));
  sales.forEach(o => {
    o.payments.filter(p=>p.verification!=='unverified'&&!isEmployeeConsumptionMethod(p.method)).forEach(p => methods.set(p.method, (methods.get(p.method) ?? 0) + p.amount));
    const date = dateInput(new Date(saleTime(o)));
    const day = days.get(date) ?? {date, count:0, units:0, revenue:0};
    day.count += 1; day.units += o.items.reduce((n,i) => n+i.qty,0); day.revenue += received(o);
    days.set(date, day);
  });
  const revenue = sales.reduce((n,o) => n+received(o),0);
  return {count:sales.length,revenue,unverified,units:sales.reduce((n,o) => n+o.items.reduce((v,i)=>v+i.qty,0),0),ticket:sales.length?revenue/sales.length:0,products:[...products.values()].sort((a,b)=>b.qty-a.qty),payments:[...methods].map(([method,amount])=>({method,amount})).sort((a,b)=>b.amount-a.amount),days:[...days.values()].sort((a,b)=>b.date.localeCompare(a.date))};
}
export const dateInput = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;

export type SalesShift = 'morning' | 'night';
// Turno da comanda; pedidos antigos sem turno usam o horário da venda: antes das 16h é manhã.
export const saleShift = (o: Order): SalesShift => o.kitchen?.shift ?? defaultCashierShift(new Date(saleTime(o)));
export type SalesShiftFilter = 'total' | SalesShift;
// Eunápolis (America/Bahia) uses UTC-03:00 year-round. Use the store's day,
// not the terminal's timezone, and keep the existing paid/received semantics.
export function dailySalesTotals(orders: Order[], day: string) {
  const start = Date.parse(`${day}T00:00:00-03:00`);
  const end = start + 24 * 60 * 60 * 1000;
  const totals = { total: { revenue: 0, count: 0 }, morning: { revenue: 0, count: 0 }, night: { revenue: 0, count: 0 } };
  for (const order of paidSalesSince(orders, start)) {
    if (saleTime(order) >= end) continue;
    const amount = received(order);
    const shift = saleShift(order);
    totals.total.count++;
    totals.total.revenue += amount;
    totals[shift].count++;
    totals[shift].revenue += amount;
  }
  return totals;
}
export function summarizeShifts(orders: Order[]) {
  return (['morning', 'night'] as const).map(shift => {
    const summary = summarizeSales(orders.filter(o => saleShift(o) === shift));
    return { shift, label: shift === 'morning' ? 'Manhã' : 'Noite', count: summary.count, units: summary.units, revenue: summary.revenue, payments: summary.payments };
  });
}
// Quem deu baixa: nome gravado na baixa; comandas antigas usam o cadastro de quem registrou o pagamento.
export function paidByName(o: Order, names?: ReadonlyMap<string, string>): string | null {
  const stamped = [...o.payments].reverse().find(p => p.byName || p.confirmedByName);
  return o.paidByName || stamped?.byName || stamped?.confirmedByName || (o.cashierId ? names?.get(o.cashierId) : undefined) || null;
}
