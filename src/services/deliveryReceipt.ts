import { supabase } from '@/integrations/supabase/client';
import type { Delivery, DeliveryAddress } from '@/lib/delivery';
import type { Order } from '@/lib/pdv-store';

export const isDeliveryOrder = (order: Pick<Order, 'type'>) => String(order.type ?? '').trim().toLowerCase() === 'delivery';
export function hasReceiptAddress(address?: DeliveryAddress): boolean {
  return Boolean(address?.street?.trim() && address.number?.trim() && address.neighborhood?.trim());
}
// Limited role-specific order lists omit addresses; reuse the authorized delivery read.
export async function receiptOrderWithDelivery(order: Order): Promise<Order> {
  if (!isDeliveryOrder(order)) return order;
  if (hasReceiptAddress(order.delivery?.address)) return order;
  let { data, error } = await supabase.rpc('read_delivery_board' as never);
  // One retry absorbs a transient database timeout before failing the print.
  if (error) ({ data, error } = await supabase.rpc('read_delivery_board' as never));
  if (error) throw new Error('Não foi possível carregar o endereço da entrega. Tente novamente.');
  const board = data as unknown as { deliveries?: Delivery[] } | null;
  const delivery = board?.deliveries?.find(d => d.order_id === order.id);
  if (!delivery || !hasReceiptAddress(delivery.address)) throw new Error('Pedido Delivery sem endereço completo (rua, número e bairro). Confira em Rotas antes de imprimir.');
  return {
    ...order,
    customerPhone: order.customerPhone || delivery.phone,
    delivery: { ...order.delivery, address: delivery.address, paymentMethod: delivery.payment_method ?? order.delivery?.paymentMethod ?? '', cashFor: '' },
  };
}