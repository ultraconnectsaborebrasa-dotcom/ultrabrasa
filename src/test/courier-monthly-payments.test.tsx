import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CourierMonthlyPayments } from '@/components/pdv/CourierMonthlyPayments';
import type { Courier } from '@/lib/delivery';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const driver = { id: 'c', name: 'Daniel', active: true } as Courier;
const row = { id:'e',courier_id:'c',courier_name:'Daniel',shift_date:'2026-12-12',shift_code:'morning',entry_at:'2026-12-12T14:05:35.000Z',exit_at:'2026-12-12T17:03:26.000Z',amount:60,paid_amount:0,updated_at:'2026-12-12T18:00:00Z',management_audit:[] };
function show() { render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><CourierMonthlyPayments couriers={[driver]} /></QueryClientProvider>); }
beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({data:[row],error:null}); });
describe('pagamentos mensais e ponto manual', () => {
 it('não consulta dados antes de selecionar entregador', () => { show(); expect(rpc).not.toHaveBeenCalled(); expect(screen.getByRole('button',{name:'Registrar ponto manual'})).toBeDisabled(); });
 it('exige motivo e preserva segundos ao marcar pago sem alterar horário', async () => {
  show(); fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  fireEvent.click(await screen.findByRole('button',{name:'Marcar pago'}));
  expect(screen.getByRole('button',{name:'Confirmar e salvar'})).toBeDisabled();
  expect(screen.getByLabelText('Valor já pago')).toHaveValue('60');
  fireEvent.change(screen.getByLabelText('Motivo do ponto e pagamento'),{target:{value:'Pagamento conferido'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar e salvar'}));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('manage_courier_time',expect.objectContaining({p_entry_at:row.entry_at,p_exit_at:row.exit_at,p_paid_amount:60,p_expected_updated_at:row.updated_at})));
 });
 it('marca pendente enviando zero, sem apagar o turno', async () => {
  rpc.mockResolvedValue({data:[{...row,paid_amount:60}],error:null}); show();
  fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  fireEvent.click(await screen.findByRole('button',{name:'Marcar pendente'}));
  expect(screen.getByLabelText('Valor já pago')).toHaveValue('0');
  fireEvent.change(screen.getByLabelText('Motivo do ponto e pagamento'),{target:{value:'Correção conferida'}});
  fireEvent.click(screen.getByRole('button',{name:'Confirmar e salvar'}));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('manage_courier_time',expect.objectContaining({p_entry_id:'e',p_paid_amount:0,p_amount:60})));
 });
});
