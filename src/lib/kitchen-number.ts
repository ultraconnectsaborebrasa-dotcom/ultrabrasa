export type KitchenIdentity = { shiftId: string; shift: 'morning' | 'night'; number: number; openedAt: number };
export type KitchenNumbered = { kitchen?: KitchenIdentity | null | undefined; createdAt?: number | undefined };
export const kitchenShiftLabel = (shift: KitchenIdentity['shift']) => shift === 'morning' ? 'MANHÃ' : 'NOITE';
export function kitchenOrderDate(order: KitchenNumbered): string | null {
  const timestamp = order.createdAt ?? order.kitchen?.openedAt;
  if (timestamp === undefined || !Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return null;
  return date.toLocaleDateString('pt-BR', { timeZone: 'America/Bahia' });
}
export function kitchenNumber(order: KitchenNumbered): string | null {
  const number = order.kitchen?.number;
  return typeof number === 'number' && Number.isSafeInteger(number) && number > 0 ? String(number).padStart(2, '0') : null;
}
export function kitchenPrintLines(order: KitchenNumbered): string[] {
  const number = kitchenNumber(order);
  return number && order.kitchen ? [`COMANDA Nº ${number}`, `TURNO: ${kitchenShiftLabel(order.kitchen.shift)}`] : [];
}
export function kitchenOrderCompare(a: { createdAt?: number } & KitchenNumbered, b: { createdAt?: number } & KitchenNumbered): number {
  if (a.kitchen && b.kitchen && a.kitchen.shiftId === b.kitchen.shiftId) return a.kitchen.number - b.kitchen.number;
  return (a.createdAt ?? 0) - (b.createdAt ?? 0);
}