import type { KitchenNumbered } from './kitchen-number';

export const DELIVERY_QR_PREFIX = 'UBDEL1:';
export function deliveryQrToken(value: string): string | null {
  const match = /^UBDEL1:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(value.trim());
  return match?.[1] ?? null;
}
export function isNightDeliveryQr(order: KitchenNumbered & { type?: string; created_at?: string }): boolean {
  if (order.type && order.type !== 'Delivery') return false;
  const timestamp = order.createdAt ?? (order.created_at ? Date.parse(order.created_at) : undefined);
  if (timestamp === undefined || !Number.isFinite(timestamp)) return false;
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bahia', hour: '2-digit', hourCycle: 'h23' }).format(timestamp)) >= 16;
}
