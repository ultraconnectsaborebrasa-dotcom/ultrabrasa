import type { CourierTimeEntry } from './courier-operations';
export type MonthlyCourierEntry = CourierTimeEntry & { updated_at: string; management_audit: { at: string; actor_name: string | null; reason: string; before?: { amount: number; paid_amount: number } | null; after?: { amount: number; paid_amount: number } }[] };
export function courierMonthSummary(entries: CourierTimeEntry[]) {
  const closed = entries.filter(entry => entry.exit_at !== null);
  const cents = (value: number) => Math.round(Number(value) * 100);
  return { days: new Set(entries.map(entry => entry.shift_date)).size, shifts: entries.length, open: entries.length - closed.length,
    total: closed.reduce((sum, entry) => sum + cents(entry.amount), 0) / 100,
    paid: closed.reduce((sum, entry) => sum + cents(entry.paid_amount ?? 0), 0) / 100,
    pending: closed.reduce((sum, entry) => sum + Math.max(0, cents(entry.amount) - cents(entry.paid_amount ?? 0)), 0) / 100 };
}
export function courierTimeStatus(entry: CourierTimeEntry) {
  return !entry.exit_at ? 'Em andamento' : Number(entry.paid_amount ?? 0) >= Number(entry.amount) ? 'Pago' : Number(entry.paid_amount ?? 0) > 0 ? 'Parcial' : 'Pendente';
}
export function localCourierDateTime(value: string) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value));
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}
export const courierTimeIso = (value: string) => new Date(`${value}:00-03:00`).toISOString();

// Date-only arithmetic uses UTC so browser timezone never changes payroll days.
export function courierWeekStart(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}
export function courierWeekEnd(start: string) {
  const date = new Date(`${start}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 6);
  return date.toISOString().slice(0, 10);
}
export type CourierPayrollMode = 'week' | 'fortnight' | 'month';
const monthEnd = (month: string) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0, 12)).toISOString().slice(0, 10);
// Quinzena: dias 1 a 15 e dia 16 ao último dia do mês do dia escolhido.
export function courierFortnight(day: string) {
  const month = day.slice(0, 7);
  return Number(day.slice(8, 10)) <= 15 ? { start: `${month}-01`, end: `${month}-15` } : { start: `${month}-16`, end: monthEnd(month) };
}
export function courierPayrollPeriod(mode: CourierPayrollMode, day: string, month: string) {
  if (mode === 'fortnight') { const period = courierFortnight(day); return { ...period, months: [day.slice(0, 7)] }; }
  const start = mode === 'week' ? courierWeekStart(day) : `${month}-01`;
  const end = mode === 'week' ? courierWeekEnd(start) : monthEnd(month);
  return { start, end, months: [...new Set([start.slice(0, 7), end.slice(0, 7)])] };
}
export function courierMoneyInput(value: string) {
  const clean = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(clean) && !/^\d+(?:\.\d{1,2})?$/.test(clean)) return NaN;
  return Number(clean.includes(',') || /^\d{1,3}(?:\.\d{3})+$/.test(clean) ? clean.replaceAll('.', '').replace(',', '.') : clean);
}
export function courierPayrollBalance(entries: CourierTimeEntry[], discounts: { amount: number; cancelled_at: string | null; settled_amount?: number }[]) {
  const summary = courierMonthSummary(entries);
  const deduction = discounts.filter(item => !item.cancelled_at).reduce((sum, item) => sum + Math.max(0, Math.round(Number(item.amount) * 100) - Math.round(Number(item.settled_amount ?? 0) * 100)), 0);
  const balance = Math.round(summary.pending * 100) - deduction;
  return { ...summary, discounts: deduction / 100, payable: Math.max(0, balance) / 100, excess: Math.max(0, -balance) / 100 };
}
