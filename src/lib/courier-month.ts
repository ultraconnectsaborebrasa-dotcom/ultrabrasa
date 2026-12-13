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
