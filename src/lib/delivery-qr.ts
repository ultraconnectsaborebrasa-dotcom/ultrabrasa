import type { KitchenNumbered } from './kitchen-number';
import { customerObservation } from './order-observation';
import { softDrinkItems } from './order-beverages';

export const DELIVERY_QR_PREFIX = 'UBDEL1:';
export function deliveryQrToken(value: string): string | null {
  const match = /^UBDEL1:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(value.trim());
  return match?.[1] ?? null;
}
export function isNightDeliveryQr(order: KitchenNumbered & { type?: string | undefined; created_at?: string | undefined }): boolean {
  if (order.type && order.type !== 'Delivery') return false;
  const timestamp = order.createdAt ?? (order.created_at ? Date.parse(order.created_at) : undefined);
  if (timestamp === undefined || !Number.isFinite(timestamp)) return false;
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Bahia', hour: '2-digit', hourCycle: 'h23' }).format(timestamp)) >= 16;
}


// Same eligibility as the server: all evening deliveries, plus lunch deliveries
// containing a marmita and either soda or a real order/item instruction (not bot/payment metadata).
export type DeliveryQrOrder = KitchenNumbered & {
  type?: string | undefined;
  created_at?: string | undefined;
  note?: string | null | undefined;
  items?: { name: string; qty: number; note?: string | null | undefined }[] | undefined;
};
export function hasSpecialMarmita(order: DeliveryQrOrder): boolean {
  const items = (order.items ?? []).filter(item => item.qty > 0);
  return items.some(item => /marmita/i.test(item.name)) &&
    Boolean(softDrinkItems(items).length || customerObservation(order.note) || items.some(item => customerObservation(item.note)));
}
export function isDeliveryQrEligible(order: DeliveryQrOrder): boolean {
  if (order.type && order.type !== 'Delivery') return false;
  const timestamp = order.createdAt ?? (order.created_at ? Date.parse(order.created_at) : undefined);
  return timestamp !== undefined && Number.isFinite(timestamp) && (isNightDeliveryQr(order) || hasSpecialMarmita(order));
}
