import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KitchenDeliveryAddress, useKitchenDeliveryAddresses } from '@/components/pdv/KitchenDeliveryAddress';
import { emptyDelivery } from '@/lib/delivery';
import type { Order } from '@/lib/pdv-store';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

type KitchenOrder = Pick<Order, 'id' | 'type' | 'delivery'>;
const address = { ...emptyDelivery().address, street: 'Rua das Flores', number: '12', neighborhood: 'Centro', complement: 'Casa 2', reference: 'Portão azul' };
const saved = { ...emptyDelivery(), address };
const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

function Cards({ orders }: { orders: KitchenOrder[] }) {
  const query = useKitchenDeliveryAddresses(orders);
  return <>{orders.map(order => <KitchenDeliveryAddress key={order.id} order={order} fallback={query.data?.get(order.id)} loading={query.isFetching} failed={query.isError} />)}</>;
}
function show(orders: KitchenOrder[]) {
  return render(<QueryClientProvider client={client()}><Cards orders={orders}/></QueryClientProvider>);
}
describe('Endereço compacto da cozinha', () => {
  beforeEach(() => rpc.mockReset());
  afterEach(cleanup);
  it('mostra o endereço abaixo do cliente sem consultar quando já está disponível', () => {
    show([{ id: 'a', type: 'Delivery', delivery: saved }, { id: 'b', type: 'Balcão', delivery: saved }]);
    expect(screen.getAllByText('Rua das Flores, 12, Casa 2, Centro')).toHaveLength(1);
    expect(screen.getByText('Ref.: Portão azul')).toBeVisible();
    expect(rpc).not.toHaveBeenCalled();
  });
  it('busca os endereços ausentes em lote e associa pelo id do pedido', async () => {
    rpc.mockResolvedValue({ data: { deliveries: [
      { order_id: 'a', address },
      { order_id: 'b', address: { ...address, street: 'Rua do Sol' } },
      { order_id: 'other', address: { ...address, street: 'Rua errada' } },
    ] }, error: null });
    show([{ id: 'a', type: 'Delivery' }, { id: 'b', type: 'Delivery' }]);
    expect(await screen.findByText('Rua das Flores, 12, Casa 2, Centro')).toBeVisible();
    expect(screen.getByText('Rua do Sol, 12, Casa 2, Centro')).toBeVisible();
    expect(screen.queryByText(/Rua errada/)).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledExactlyOnceWith('read_delivery_board_scoped', { p_active_only: true });
  });
  it('preserva autorização e mostra a falha sem tentar outra consulta', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Sem permissão' } });
    show([{ id: 'a', type: 'Delivery' }]);
    expect(await screen.findByText('Não foi possível carregar o endereço')).toBeVisible();
    expect(rpc).toHaveBeenCalledTimes(1);
  });
  it('usa a leitura legada somente se a versão otimizada não existir', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202' } }).mockResolvedValueOnce({ data: { deliveries: [{ order_id: 'a', address }] }, error: null });
    show([{ id: 'a', type: 'Delivery' }]);
    await waitFor(() => expect(screen.getByText('Rua das Flores, 12, Casa 2, Centro')).toBeVisible());
    expect(rpc).toHaveBeenNthCalledWith(2, 'read_delivery_board');
  });
});
