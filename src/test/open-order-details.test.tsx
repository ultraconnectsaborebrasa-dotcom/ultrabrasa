import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditOpenOrderDialog } from '@/components/pdv/EditOpenOrderDialog';
import { emptyDelivery } from '@/lib/delivery';

const mocks = vi.hoisted(() => ({ rpc: vi.fn().mockResolvedValue({ error: null }), flush: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => mocks.flush }));
vi.mock('@/lib/courier-push.functions', () => ({ flushCourierPush: vi.fn() }));

describe('dados da mesma comanda', () => {
  afterEach(cleanup);
  beforeEach(() => vi.clearAllMocks());
  it('edita a mesma comanda com endereço salvo sem latitude e longitude', async () => {
    const address = { ...emptyDelivery().address, street: 'Rua A', number: '10', neighborhood: 'Centro' };
    Reflect.deleteProperty(address, 'latitude');Reflect.deleteProperty(address, 'longitude');
    const onSaved=vi.fn();
    render(<QueryClientProvider client={new QueryClient()}><EditOpenOrderDialog order={{id:'sem-coordenadas',number:1194,status:'pronto',type:'Delivery',delivery:{...emptyDelivery(),address},items:[{productId:'marmita',name:'Marmita',qty:1,price:19.9}]}} products={[]} serviceFeePct={0} onClose={vi.fn()} onSaved={onSaved}/></QueryClientProvider>);
    fireEvent.change(screen.getByLabelText('Nome do cliente', {exact:true}),{target:{value:'Nome corrigido'}});
    fireEvent.click(screen.getByRole('button',{name:'Salvar alterações'}));
    await waitFor(()=>expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.rpc).toHaveBeenCalledWith('update_pdv_open_order_details',expect.objectContaining({order_id:'sem-coordenadas',details:expect.objectContaining({customer:'Nome corrigido',delivery:expect.objectContaining({address:expect.objectContaining({latitude:'',longitude:''})})})}));
  });
  it('remove um item da mesma comanda e atualiza as consultas do entregador', async () => {
    const client = new QueryClient();
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const onSaved = vi.fn();
    render(<QueryClientProvider client={client}><EditOpenOrderDialog order={{ id: 'comanda-original', number: 1118, status: 'pronto', customer: 'Cliente', items: [{ uid: 'marmita', productId: 'marmita', name: 'Marmita completa', qty: 2, price: 19.9 }, { uid: 'coca', productId: 'coca', name: 'Coca-Cola 350 ml', qty: 1, price: 6 }] }} products={[]} serviceFeePct={0} onClose={vi.fn()} onSaved={onSaved} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Remover Marmita completa' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith('update_pdv_open_order_details', { order_id: 'comanda-original', input_items: [{ uid: 'coca', productId: 'coca', qty: 1, note: '' }], order_note: '', details: { customer: 'Cliente', customerPhone: '' } });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['delivery-board'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['courier-operations'] });
  });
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