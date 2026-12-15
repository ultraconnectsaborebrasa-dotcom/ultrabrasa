import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Checkout } from '@/components/pdv/Checkout';
import { ReceiveAndSendDialog } from '@/components/pdv/ReceiveAndSendDialog';
import { EMPLOYEE_CONSUMPTION_METHOD } from '@/lib/employee-consumption';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
afterEach(cleanup);

function provider(children: ReactNode) {
  return <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>;
}

describe('consumo de funcionário no recebimento direto', () => {
  it('exige Lucas e envia a seleção com identidade única no Caixa', async () => {
    rpc.mockResolvedValue({ data: [{ key: 'staff:lucas', name: 'Lucas', label: 'Atendente' }], error: null });
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(provider(<ReceiveAndSendDialog total={39.8} methods={['Dinheiro', 'Pix']} busy={false} onClose={vi.fn()} onConfirm={onConfirm} />));
    fireEvent.change(screen.getByLabelText('Forma de pagamento do novo pedido'), { target: { value: EMPLOYEE_CONSUMPTION_METHOD } });
    expect(screen.getByRole('button', { name: 'Lançar para descontar' })).toBeDisabled();
    const personSelect = await screen.findByLabelText('Funcionário para descontar');
    await screen.findByRole('option', { name: 'Lucas · Atendente' });
    await waitFor(() => expect(personSelect).toBeEnabled());
    fireEvent.change(personSelect, { target: { value: 'staff:lucas' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lançar para descontar' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Lançar para descontar' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledWith(EMPLOYEE_CONSUMPTION_METHOD, undefined, { person: 'staff:lucas', entryId: expect.any(String) }));
  });

  it('oferece o mesmo lançamento na cobrança do administrador sem criar pagamento comum', async () => {
    rpc.mockResolvedValue({ data: [{ key: 'staff:lucas', name: 'Lucas', label: 'Atendente' }], error: null });
    const onEmployeeConfirm = vi.fn().mockResolvedValue(undefined);
    const onConfirm = vi.fn();
    render(provider(<Checkout open total={39.8} methods={['Dinheiro', 'Pix']} title="Cobrar pedido" onClose={vi.fn()} onConfirm={onConfirm} onEmployeeConfirm={onEmployeeConfirm} />));
    fireEvent.click(screen.getByRole('button', { name: EMPLOYEE_CONSUMPTION_METHOD }));
    const personSelect = await screen.findByLabelText('Funcionário para descontar');
    await screen.findByRole('option', { name: 'Lucas · Atendente' });
    await waitFor(() => expect(personSelect).toBeEnabled());
    fireEvent.change(personSelect, { target: { value: 'staff:lucas' } });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Lançar comanda para descontar' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Lançar comanda para descontar' }));
    await waitFor(() => expect(onEmployeeConfirm).toHaveBeenCalledWith('staff:lucas', expect.any(String)));
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
