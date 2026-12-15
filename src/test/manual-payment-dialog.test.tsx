import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ManualPaymentDialog } from '@/components/pdv/ManualPaymentDialog';
import { supabase } from '@/integrations/supabase/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { EMPLOYEE_CONSUMPTION_METHOD } from '@/lib/employee-consumption';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(cleanup);

describe('janela de recebimento na cozinha', () => {
  it('aplica desconto e acréscimo junto com o pagamento', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    render(<ManualPaymentDialog order={{id:'pedido-ajuste',number:1,total:39.8}} methods={['Dinheiro']} onClose={vi.fn()} onPaid={vi.fn()}/>);
    fireEvent.change(screen.getByLabelText('Desconto em reais'),{target:{value:'5'}});
    fireEvent.change(screen.getByLabelText('Acréscimo em reais'),{target:{value:'2'}});
    fireEvent.change(screen.getByLabelText('Forma de pagamento'),{target:{value:'Dinheiro'}});
    fireEvent.click(screen.getByRole('button',{name:'Confirmar baixa'}));
    await waitFor(()=>expect(supabase.rpc).toHaveBeenCalledWith('pay_pdv_adjusted',{p_order:'pedido-ajuste',p_method:'Dinheiro',p_discount:5,p_extra:2,p_mark_ready:false}));
  });
  it('lança dois hambúrgueres de R$ 19,90 como débito de Lucas, sem usar pagamento em dinheiro', async () => {
    vi.mocked(supabase.rpc).mockImplementation((async (name: string) => ({
      data: name === 'read_team_consumption_people' ? [{ key: 'staff:lucas', name: 'Lucas', label: 'Atendente' }] : { total: 39.8 }, error: null,
    })) as never);
    const onPaid = vi.fn();
    render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><ManualPaymentDialog order={{ id: 'comanda-lucas', number: 123, total: 39.8, items: [{ price: 19.9, qty: 2 }] }} methods={['Dinheiro']} onClose={vi.fn()} onPaid={onPaid} /></QueryClientProvider>);
    fireEvent.change(screen.getByLabelText('Forma de pagamento'), { target: { value: EMPLOYEE_CONSUMPTION_METHOD } });
    const personSelect = await screen.findByLabelText('Funcionário para descontar');
    await screen.findByRole('option', { name: 'Lucas · Atendente' });
    await waitFor(() => expect(personSelect).toBeEnabled());
    fireEvent.change(personSelect, { target: { value: 'staff:lucas' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lançar para descontar' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Lançar para descontar' }));
    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('pay_pdv_employee_consumption', {
      p_order: 'comanda-lucas', p_person: 'staff:lucas', p_entry: expect.any(String), p_discount: 0, p_extra: 0, p_mark_ready: false,
    }));
    expect(supabase.rpc).not.toHaveBeenCalledWith('pay_pdv_cashier', expect.anything());
    expect(onPaid).toHaveBeenCalledWith(EMPLOYEE_CONSUMPTION_METHOD);
  });
  it('recebe e marca o pedido em preparo como pronto', async () => {
    vi.mocked(supabase.rpc).mockResolvedValue({ data: null, error: null } as never);
    const onPaid = vi.fn();
    const onClose = vi.fn();
    render(
      <ManualPaymentDialog
        order={{ id: 'pedido-cozinha', number: 901, total: 19.9 }}
        methods={['Pix', 'Dinheiro']}
        markReady
        onPaid={onPaid}
        onClose={onClose}
      />,
    );

    fireEvent.change(screen.getByLabelText('Forma de pagamento'), { target: { value: 'Pix' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receber e dar baixa' }));

    await waitFor(() => expect(supabase.rpc).toHaveBeenCalledWith('pay_pdv_kitchen', {
      order_id: 'pedido-cozinha',
      payment_method: 'Pix',
    }));
    expect(onPaid).toHaveBeenCalledWith('Pix');
    expect(onClose).toHaveBeenCalledOnce();
  });
});
