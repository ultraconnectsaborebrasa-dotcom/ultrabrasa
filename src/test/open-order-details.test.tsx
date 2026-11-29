import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { EditOpenOrderDialog } from '@/components/pdv/EditOpenOrderDialog';
import { emptyDelivery } from '@/lib/delivery';

const mocks = vi.hoisted(() => ({ rpc: vi.fn().mockResolvedValue({ error: null }), flush: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => mocks.flush }));
vi.mock('@/lib/courier-push.functions', () => ({ flushCourierPush: vi.fn() }));

describe('dados da mesma comanda', () => {
  it('salva nome, contato e endereço com o identificador original, sem criar outro pedido', async () => {
    const delivery = { ...emptyDelivery(), address: { ...emptyDelivery().address, street: 'Rua antiga', number: '1', neighborhood: 'Centro', latitude: '-16.37', longitude: '-39.58' } };
    const onSaved = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(<QueryClientProvider client={client}><EditOpenOrderDialog order={{ id: 'comanda-original-1118', number: 1118, type: 'Delivery', status: 'pronto', customer: 'Cliente anterior', customerPhone: '73999990000', delivery, items: [{ uid: 'item-original', productId: 'coca', name: 'Coca-Cola 350 ml', qty: 1, price: 6 }] }} products={[{ id: 'coca', name: 'Coca-Cola 350 ml', category: 'Bebidas', price: 6, stock: 3, active: true }]} serviceFeePct={10} onClose={vi.fn()} onSaved={onSaved} /></QueryClientProvider>);
    fireEvent.change(screen.getByLabelText('Nome do cliente', { exact: true }), { target: { value: 'Cliente corrigido' } });
    fireEvent.change(screen.getByLabelText('WhatsApp', { exact: true }), { target: { value: '73999990001' } });
    fireEvent.change(screen.getByLabelText('Rua *', { exact: true }), { target: { value: 'Rua correta' } });
    fireEvent.change(screen.getByLabelText('Número *', { exact: true }), { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('update_pdv_open_order_details', {
      order_id: 'comanda-original-1118', input_items: [{ uid: 'item-original', productId: 'coca', qty: 1, note: '' }], order_note: '',
      details: { customer: 'Cliente corrigido', customerPhone: '73999990001', delivery: { ...delivery, address: { ...delivery.address, street: 'Rua correta', number: '25', latitude: '', longitude: '' } } },
    });
  });
});