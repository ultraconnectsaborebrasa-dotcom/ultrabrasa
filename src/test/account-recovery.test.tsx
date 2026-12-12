import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountGate } from '@/components/pdv/AccountGate';

const mocks = vi.hoisted(() => ({ getSession: vi.fn(), getUser: vi.fn(), rpc: vi.fn(), from: vi.fn(), signOut: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: mocks, rpc: mocks.rpc, from: mocks.from } }));
vi.mock('@tanstack/react-query', async importOriginal => ({ ...await importOriginal<typeof import('@tanstack/react-query')>(), useQueryClient: () => ({ cancelQueries: vi.fn(), clear: vi.fn() }) }));
vi.mock('@tanstack/react-router', async importOriginal => ({ ...await importOriginal<typeof import('@tanstack/react-router')>(), useNavigate: () => vi.fn() }));
vi.mock('@/components/pdv/CourierDesk', () => ({ CourierDesk: () => <p>Conta do entregador conectada</p> }));
vi.mock('@/lib/pdv-cloud', () => ({ openCloud: vi.fn(), saveCloud: vi.fn(), watchCloud: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSession.mockResolvedValue({ data: { session: {} }, error: null });
  mocks.getUser.mockResolvedValue({ data: { user: { id: 'test-user' } }, error: null });
  mocks.rpc.mockResolvedValue({ error: null });
  mocks.from.mockImplementation((table: string) => ({ select: () => ({ eq: () => table === 'user_roles' ? Promise.resolve({ data: [{ role: 'courier' }], error: null }) : { maybeSingle: async () => ({ data: { display_name: 'Teste' }, error: null }) } }) }));
});
afterEach(cleanup);
describe('recuperação do acesso após interrupção', () => {
  it('não trata falha temporária como saída e recupera ao voltar a conexão', async () => {
    mocks.getUser.mockResolvedValueOnce({ data: { user: null }, error: new Error('Sem conexão') });
    render(<AccountGate>{() => <p>Administrador</p>}</AccountGate>);
    await screen.findByText(/sua conta não foi desconectada/);
    expect(mocks.signOut).not.toHaveBeenCalled();
    fireEvent(window, new Event('online'));
    await screen.findByText('Conta do entregador conectada');
    expect(mocks.getSession).toHaveBeenCalledTimes(2);
    expect(mocks.signOut).not.toHaveBeenCalled();
  });
  it('sem usuário verificado não libera o acesso', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: null });
    render(<AccountGate>{() => <p>Administrador</p>}</AccountGate>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Verificar acesso' })).toBeInTheDocument());
    expect(screen.queryByText('Conta do entregador conectada')).not.toBeInTheDocument();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});