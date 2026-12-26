import { canFinishDelivery, type Delivery, type DeliveryRoute } from './delivery';

export function courierRouteProgress(stops: Delivery[]) {
  const ordered = [...stops].sort((a, b) => a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const nextStop = ordered.find(stop => canFinishDelivery(stop.status)) ?? null;
  const delivered = ordered.filter(stop => stop.status === 'Entregue').length;
  const ready = ordered.length > 0 && ordered.every(stop => stop.status === 'Pronto para entrega');
  const moving = ordered.some(stop => stop.status === 'Em rota');
  const waiting = ordered.some(stop => stop.status === 'Aguardando preparo');
  return { ordered, nextStop, delivered, ready, moving, waiting };
}

export function courierRouteStatus(stops: Delivery[]): string {
  const progress = courierRouteProgress(stops);
  if (!progress.nextStop) return 'Concluída';
  if (progress.moving) return 'Em rota';
  if (progress.ready) return 'Pronta para sair';
  if (progress.waiting) return 'Aguardando preparo';
  return 'Em organização';
}

/**
 * One canonical queue per courier across every batch (route_id): the saved sequence first, then
 * newly assigned stops by batch age and internal position. Mirrors reorder_courier_deliveries.
 */
export function courierDeliveryQueue(deliveries: Delivery[], routes: DeliveryRoute[], courierId?: string): Delivery[] {
  const batches = new Map(routes.map(route => [route.id, route]));
  const batch = (delivery: Delivery) => (delivery.route_id ? batches.get(delivery.route_id) : undefined);
  return deliveries
    .filter(delivery => canFinishDelivery(delivery.status) && Boolean(batch(delivery)) && (courierId === undefined || batch(delivery)?.courier_id === courierId))
    .sort((a, b) => {
      const first = a.courier_sequence ?? null, second = b.courier_sequence ?? null;
      if (first !== second) return first === null ? 1 : second === null ? -1 : first - second;
      return (batch(a)?.created_at ?? '').localeCompare(batch(b)?.created_at ?? '') || a.position - b.position || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
}
