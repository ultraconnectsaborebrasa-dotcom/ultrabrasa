import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EditOpenOrderDialog, type EditableOpenOrder } from '@/components/pdv/EditOpenOrderDialog';

const { rpcMock } = vi.hoisted(() => ({ rpcMock: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: rpcMock } }));
vi.mock('@tanstack/react-start', () => ({useServerFn:()=>vi.fn().mockResolvedValue(undefined)}));
vi.mock('@/lib/courier-push.functions', () => ({flushCourierPush:vi.fn()}));

const order: EditableOpenOrder = {
  id: 'order-1', number: 42, status: 'cozinha', note: 'Chamar ao ficar pronto', payments: [], discount: 0, fee: 0, serviceFee: false,
  items: [{ uid: 'old-1', productId: 'product-espeto', name: 'Espeto', qty: 2, price: 8, note: 'Ao ponto' }],
};
const products = [
  { id: 'product-espeto', name: 'Espeto', category: 'Espetinhos', price: 8, stock: 5, active: true },
  { id: 'product-refri', name: 'Refrigerante', category: 'Bebidas', price: 6, stock: 2, active: true },
];

describe('janela de edição da comanda', () => {
  afterEach(cleanup);
  beforeEach(() => rpcMock.mockReset().mockResolvedValue({ error: null }));

  it('adiciona e remove produtos e salva as observações sem alterar a etapa', async () => {
    const saved = vi.fn();
    const closed = vi.fn();
    render(<QueryClientProvider client={new QueryClient()}><EditOpenOrderDialog order={order} products={products} serviceFeePct={0} onClose={closed} onSaved={saved} /></QueryClientProvider>);

    fireEvent.click(screen.getByRole('button', { name: /Refrigerante\s+R\$\s*6/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Observação de Refrigerante' }), { target: { value: 'Bem gelado' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Observações gerais da comanda' }), { target: { value: 'Cliente ligou' } });
    fireEvent.click(screen.getByRole('button', { name: 'Remover Espeto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));

    await waitFor(() => expect(rpcMock).toHaveBeenCalledOnce());
    expect(rpcMock).toHaveBeenCalledWith('edit_pdv_paid_order', {
      order_id: 'order-1',
      input_items: [{ productId: 'product-refri', qty: 1, note: 'Bem gelado' }],
      order_note: 'Cliente ligou',
      details: {customer:'',customerPhone:''},
    });
    expect(saved).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
  });

  it.each(['entrega','entregue','retirado','pago'])('salva comanda finalizada %s sem enviar nova etapa ou pagamentos', async status => {
    render(<QueryClientProvider client={new QueryClient()}><EditOpenOrderDialog order={{...order,status,paymentStatus:'pago',payments:[{method:'Pix',amount:16}]}} products={products} serviceFeePct={0} onClose={vi.fn()} onSaved={vi.fn()}/></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button',{name:'Salvar alterações'}));
    await waitFor(()=>expect(rpcMock).toHaveBeenCalledWith('edit_pdv_paid_order',expect.objectContaining({order_id:'order-1'})));
    expect(rpcMock.mock.calls[0]?.[1]).not.toHaveProperty('payments');
    expect(rpcMock.mock.calls[0]?.[1]).not.toHaveProperty('status');
  });

  it('não deixa salvar uma comanda sem nenhum item', () => {
    render(<QueryClientProvider client={new QueryClient()}><EditOpenOrderDialog order={order} products={products} serviceFeePct={0} onClose={vi.fn()} onSaved={vi.fn()} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Remover Espeto' }));
    expect(screen.getByRole('button', { name: 'Salvar alterações' })).toBeDisabled();
    expect(rpcMock).not.toHaveBeenCalled();
  });
  it('separa os dados automáticos do catálogo ao editar e preserva o pagamento no registro', async () => {
    const catalog = 'Catálogo digital — pedido C1838 · Pagamento na entrega (pendente): Crédito · Levar maquininha';
    render(<QueryClientProvider client={new QueryClient()}><EditOpenOrderDialog order={{...order,note:catalog}} products={products} serviceFeePct={0} onClose={vi.fn()} onSaved={vi.fn()}/></QueryClientProvider>);
    const textarea = screen.getByRole('textbox', { name: 'Observações gerais da comanda' });
    expect(textarea).toHaveValue('');
    expect(screen.getByText(catalog)).toBeVisible();
    fireEvent.change(textarea, {target:{value:'Sem cebola'}});
    fireEvent.click(screen.getByRole('button',{name:'Salvar alterações'}));
    await waitFor(()=>expect(rpcMock).toHaveBeenCalledWith('edit_pdv_paid_order',expect.objectContaining({order_note:catalog+' · Sem cebola'})));
  });
});
