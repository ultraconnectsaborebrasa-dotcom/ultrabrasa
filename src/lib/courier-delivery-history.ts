import { saoPauloDay } from './courier-operations';
import { addressText, type Delivery } from './delivery';

const completionDate = (delivery: Delivery) => delivery.delivered_at ?? delivery.created_at;

export function courierDeliveryHistory(
  deliveries: Delivery[],
  filter: { day?: string; query?: string } = {},
): Delivery[] {
  const query = filter.query?.trim().toLocaleLowerCase('pt-BR') ?? '';
  return deliveries
    .filter(delivery => delivery.status === 'Entregue')
    .filter(delivery => !filter.day || saoPauloDay(new Date(completionDate(delivery))) === filter.day)
    .filter(delivery => !query || `#${delivery.number} ${delivery.customer} ${delivery.phone} ${addressText(delivery.address)}`.toLocaleLowerCase('pt-BR').includes(query))
    .sort((first, second) => new Date(completionDate(second)).getTime() - new Date(completionDate(first)).getTime());
}

export function formatCourierDeliveryDateTime(value: string | null): string {
  if (!value) return 'Horário não registrado';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Horário não registrado';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}
