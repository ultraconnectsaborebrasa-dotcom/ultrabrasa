import type { Order } from './pdv-store';
import { courierMoneyInput } from './courier-month';

export type CashierShift = 'morning' | 'night';
export type CashierSession = { id: string; user_id: string; user_name: string; shift_code: string; opened_at: string; opening_amount: number; closed_at: string | null; closing_amount: number | null; abandoned: boolean };
export const CASH_METHOD = 'Dinheiro';
export const cashierShiftLabel = (shift: string) => shift === 'morning' ? 'Manhã' : 'Noite';
const hourFormatter = new Intl.DateTimeFormat('en', { timeZone: 'America/Bahia', hour: '2-digit', hourCycle: 'h23' });
export function defaultCashierShift(now = new Date()): CashierShift {
  const hour = Number(hourFormatter.format(now));
  return hour < 16 ? 'morning' : 'night';
}
export function cashAmountInput(value: string): number | null {
  const amount = courierMoneyInput(value);
  return Number.isFinite(amount) && amount >= 0 && amount <= 100000 ? Math.round(amount * 100) / 100 : null;
}
const cents = (value: number) => Math.round(Number(value) * 100);
// Conferência do administrador: abertura + baixas em dinheiro feitas por esse usuário durante o período.
export function cashierSessionSummary(session: CashierSession, orders: Order[], now = Date.now()) {
  const from = Date.parse(session.opened_at);
  const to = session.closed_at ? Date.parse(session.closed_at) : now;
  let cash = 0;
  for (const order of orders) {
    if (order.status === 'cancelado') continue;
    for (const payment of order.payments) {
      if (payment.method === CASH_METHOD && payment.verification !== 'unverified' && payment.by === session.user_id && typeof payment.at === 'number' && payment.at >= from && payment.at <= to) cash += cents(payment.amount);
    }
  }
  const expected = cents(session.opening_amount) + cash;
  const counted = session.closing_amount === null ? null : cents(session.closing_amount);
  return { cashReceived: cash / 100, expected: expected / 100, difference: counted === null ? null : (counted - expected) / 100 };
}
