import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CashierSessionGate } from '@/components/pdv/CashierSession';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/components/pdv/Brand', () => ({ Brand: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const signOut = vi.fn(async () => {});
const show = () => render(<CashierSessionGate signOut={signOut}>{exit => <button onClick={() => void exit()}>Sair</button>}</CashierSessionGate>);

describe('conferência cega do usuário Caixa', () => {
  beforeEach(() => { rpc.mockReset(); signOut.mockClear(); });
  afterEach(cleanup);
  it('só libera o caixa depois de informar o dinheiro da abertura', async () => {
    rpc.mockImplementation(async (name: string) => ({ data: name === 'cashier_session_status' ? { open: false } : { open: true }, error: null }));
    show();
    const amount = await screen.findByLabelText('Dinheiro no caixa na abertura');
    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Confirmar e abrir o caixa' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Noite' }));
    fireEvent.change(amount, { target: { value: '150,50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar e abrir o caixa' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('open_cashier_session', { p_shift: 'night', p_amount: 150.5 }));
    expect(await screen.findByRole('button', { name: 'Sair' })).toBeInTheDocument();
  });
  it('ao sair exige o dinheiro contado e não mostra valores do caixa', async () => {
    rpc.mockImplementation(async (name: string) => ({ data: name === 'cashier_session_status' ? { open: true } : true, error: null }));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(signOut).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Registrar e sair' })).toBeDisabled();
    expect(document.body.textContent).not.toMatch(/R\$\s*\d|esperado|diferença|faturamento/i);
    fireEvent.change(screen.getByLabelText('Dinheiro no caixa no fechamento'), { target: { value: '170' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar e sair' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('close_cashier_session', { p_amount: 170 }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });
  it('mantém o caixa na tela quando o fechamento falha', async () => {
    rpc.mockImplementation(async (name: string) => name === 'cashier_session_status' ? { data: { open: true }, error: null } : { data: null, error: { message: 'Falha de rede' } });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    fireEvent.change(screen.getByLabelText('Dinheiro no caixa no fechamento'), { target: { value: '170' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar e sair' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('close_cashier_session', { p_amount: 170 }));
    expect(signOut).not.toHaveBeenCalled();
  });
});
