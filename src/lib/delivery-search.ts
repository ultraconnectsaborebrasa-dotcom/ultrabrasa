import { addressText, type Delivery } from './delivery';

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
export function matchesDeliverySearch(delivery: Pick<Delivery, 'number' | 'customer' | 'address' | 'phone' | 'status'>, query: string, courierName = ''): boolean {
  const text = normalize(query);
  if (!text) return false;
  const haystack = normalize(`${delivery.number} ${delivery.customer} ${addressText(delivery.address)} ${delivery.address.reference} ${courierName} ${delivery.status}`);
  const phoneQuery = query.replace(/\D/g, '');
  return text.split(/\s+/).every(word => haystack.includes(word)) ||
    (phoneQuery.length >= 3 && /^[\d\s()+-]+$/.test(query) && delivery.phone.replace(/\D/g, '').includes(phoneQuery));
}