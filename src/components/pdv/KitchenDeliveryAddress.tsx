import { useQuery } from '@tanstack/react-query';
import { MapPin } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Delivery, DeliveryAddress } from '@/lib/delivery';
import type { Order } from '@/lib/pdv-store';
import { hasReceiptAddress, isDeliveryOrder } from '@/services/deliveryReceipt';

type KitchenOrder = Pick<Order, 'id' | 'type' | 'delivery'>;

// The cashier projection may omit addresses. Retrieve them together, only when
// missing, using the same authorized board as the delivery/printing screens.
export function useKitchenDeliveryAddresses(orders: KitchenOrder[]) {
  const missingIds = orders
    .filter(order => isDeliveryOrder(order) && !hasReceiptAddress(order.delivery?.address))
    .map(order => order.id)
    .sort();
  return useQuery({
    queryKey: ['kitchen-delivery-addresses', missingIds],
    enabled: missingIds.length > 0,
    gcTime: 0,
    queryFn: async () => {
      const scoped = await supabase.rpc('read_delivery_board_scoped' as never, { p_active_only: true } as never);
      let data: unknown = scoped.data;
      if (scoped.error) {
        if (!['PGRST202', '42883'].includes(scoped.error.code)) throw new Error(scoped.error.message);
        const legacy = await supabase.rpc('read_delivery_board');
        if (legacy.error) throw new Error(legacy.error.message);
        data = legacy.data;
      }
      const ids = new Set(missingIds);
      const deliveries = (data as { deliveries?: Delivery[] } | null)?.deliveries ?? [];
      return new Map(deliveries.filter(d => ids.has(d.order_id) && d.address).map(d => [d.order_id, d.address]));
    },
  });
}

export function KitchenDeliveryAddress({ order, fallback, loading, failed }: {
  order: KitchenOrder;
  fallback: DeliveryAddress | undefined;
  loading: boolean;
  failed: boolean;
}) {
  if (!isDeliveryOrder(order)) return null;
  const saved = order.delivery?.address;
  const address = hasReceiptAddress(saved) ? saved : fallback ?? saved;
  const line = [address?.street, address?.number, address?.complement, address?.neighborhood].filter(Boolean).join(', ');
  return <div className="mt-1 flex items-start gap-1.5 text-xs leading-snug text-muted-foreground">
    <MapPin size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
    <div className="min-w-0 break-words">
      {line && <p>{line}</p>}
      {address?.reference && <p>Ref.: {address.reference}</p>}
      {!hasReceiptAddress(address) && <p>{loading ? 'Carregando endereço…' : failed ? 'Não foi possível carregar o endereço' : 'Endereço incompleto · confira em Rotas'}</p>}
    </div>
  </div>;
}
