import { canFinishDelivery, deliveryMarmitaQuantity, isLateDelivery, type Delivery } from './delivery';

export const DELIVERY_LATE_MINUTES = 60;
export type DeliveryQueue = 'ready' | 'marmitas' | 'moving' | 'waiting' | 'late';

export function matchesDeliveryQueue(delivery: Delivery, queue: DeliveryQueue, now = Date.now(), lateMinutes = DELIVERY_LATE_MINUTES) {
  if (!canFinishDelivery(delivery.status)) return false;
  switch (queue) {
    case 'ready':
    case 'marmitas': return delivery.status === 'Pronto para entrega' && !delivery.route_id && !delivery.courier_id;
    case 'moving': return delivery.status === 'Em rota';
    case 'waiting': return delivery.status === 'Aguardando preparo';
    case 'late': return isLateDelivery(delivery, lateMinutes, now);
  }
}

export function deliveryQueueCounts(deliveries: Delivery[], now = Date.now(), lateMinutes = DELIVERY_LATE_MINUTES) {
  const ready = deliveries.filter(d => matchesDeliveryQueue(d, 'ready', now, lateMinutes));
  return {
    ready: ready.length,
    marmitas: ready.reduce((sum, delivery) => sum + deliveryMarmitaQuantity(delivery), 0),
    moving: deliveries.filter(d => matchesDeliveryQueue(d, 'moving', now, lateMinutes)).length,
    waiting: deliveries.filter(d => matchesDeliveryQueue(d, 'waiting', now, lateMinutes)).length,
    late: deliveries.filter(d => matchesDeliveryQueue(d, 'late', now, lateMinutes)).length,
  };
}

export function isUrgentDelivery(delivery: Pick<Delivery, 'urgent_at' | 'status'>) {
  return canFinishDelivery(delivery.status) && Boolean(delivery.urgent_at);
}

// Only unassigned/store attention lists are sorted; never reorder an assigned courier queue.
export function prioritizeDeliveryAttention(deliveries: Delivery[]) {
  return [...deliveries].sort((a,b) => Number(isUrgentDelivery(b)) - Number(isUrgentDelivery(a)));
}
