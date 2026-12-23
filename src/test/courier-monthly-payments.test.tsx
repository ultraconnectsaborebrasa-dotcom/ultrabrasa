import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CourierMonthlyPayments } from '@/components/pdv/CourierMonthlyPayments';
import type { Courier } from '@/lib/delivery';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
vi.mock('@/lib/courier-operations', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/courier-operations')>(), saoPauloDay: () => '2026-12-12' }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const driver = { id: 'c', name: 'Daniel', active: true } as Courier;
const row = { id:'e',courier_id:'c',courier_name:'Daniel',shift_date:'2026-12-12',shift_code:'morning',entry_at:'2026-12-12T14:05:35.000Z',exit_at:'2026-12-12T17:03:26.000Z',amount:60,paid_amount:0,updated_at:'2026-12-12T18:00:00Z',management_audit:[] };
function show() { render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><CourierMonthlyPayments couriers={[driver]} /></QueryClientProvider>); }
beforeEach(() => { rpc.mockReset(); rpc.mockImplementation(async (name: string) => ({data: name === 'read_courier_deductions' ? [] : [row],error:null})); });
describe('pagamentos mensais e ponto manual', () => {
 it('não consulta dados antes de selecionar entregador', () => { show(); expect(rpc).not.toHaveBeenCalled(); expect(screen.getByRole('button',{name:'Registrar ponto manual'})).toBeDisabled(); });
 it('marca pago em um toque, sem abrir a edição nem pedir motivo, preservando horários', async () => {
  show(); fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  fireEvent.click(await screen.findByRole('button',{name:'Marcar pago'}));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('manage_courier_time',expect.objectContaining({p_entry_id:'e',p_entry_at:row.entry_at,p_exit_at:row.exit_at,p_amount:60,p_paid_amount:60,p_reason:'Marcado como pago',p_expected_updated_at:row.updated_at})));
  expect(screen.queryByLabelText('Motivo do ponto e pagamento')).not.toBeInTheDocument();
 });
 it('marca pendente em um toque enviando zero, sem apagar o turno', async () => {
  rpc.mockImplementation(async (name: string) => ({data: name === 'read_courier_deductions' ? [] : [{...row,paid_amount:60}],error:null})); show();
  fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  fireEvent.click(await screen.findByRole('button',{name:'Marcar pendente'}));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('manage_courier_time',expect.objectContaining({p_entry_id:'e',p_paid_amount:0,p_amount:60,p_reason:'Marcado como pendente'})));
  expect(screen.queryByLabelText('Motivo do ponto e pagamento')).not.toBeInTheDocument();
 });
 it('mostra a quinzena do dia escolhido', async () => {
  show(); fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  fireEvent.change(screen.getByLabelText('Período dos pagamentos'),{target:{value:'fortnight'}});
  expect(await screen.findByText(/01\/12\/2026 a 15\/12\/2026/)).toBeInTheDocument();
 });
});

describe('lançamento de desconto e atualização', () => {
 it('exige descrição e valor e atualiza o saldo após registrar', async () => {
  const discounts: unknown[] = [];
  rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
   if(name === 'add_courier_deduction') { discounts.push({id:'d',entry_date:args['p_date'],description:args['p_description'],amount:args['p_amount'],cancelled_at:null,created_at:'2026-12-12T15:00:00Z'}); return {data:'d',error:null}; }
   return {data:name === 'read_courier_deductions' ? [...discounts] : [row],error:null};
  });
  show(); fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  await screen.findByRole('button',{name:'Marcar pago'});
  fireEvent.click(screen.getByRole('button',{name:'Adicionar desconto'}));
  expect(screen.getByRole('button',{name:'Registrar desconto'})).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Descrição do desconto'),{target:{value:'Vale gasolina'}});
  fireEvent.change(screen.getByLabelText('Valor do desconto'),{target:{value:'19,90'}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar desconto'}));
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_courier_deduction',{p_courier_id:'c',p_date:'2026-12-12',p_description:'Vale gasolina',p_amount:19.9}));
  expect(await screen.findByText('Vale gasolina')).toBeInTheDocument();
  await waitFor(() => expect(screen.getByText('Líquido a pagar').parentElement).toHaveTextContent('40,10'));
 });
 it('mantém formulário aberto quando o lançamento falha', async () => {
  rpc.mockImplementation(async (name: string) => name === 'add_courier_deduction' ? {data:null,error:{message:'Falha temporária'}} : {data:name === 'read_courier_deductions' ? [] : [row],error:null});
  show(); fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  await screen.findByRole('button',{name:'Marcar pago'});
  fireEvent.click(screen.getByRole('button',{name:'Adicionar desconto'}));
  fireEvent.change(screen.getByLabelText('Descrição do desconto'),{target:{value:'Consumo lanche'}});
  fireEvent.change(screen.getByLabelText('Valor do desconto'),{target:{value:'10'}});
  fireEvent.click(screen.getByRole('button',{name:'Registrar desconto'}));
  await waitFor(() => expect(screen.getByRole('button',{name:'Registrar desconto'})).toBeEnabled());
  expect(screen.getByLabelText('Descrição do desconto')).toHaveValue('Consumo lanche');
 });
 it('consulta ambos os meses para uma semana completa e permite mensal', async () => {
  show(); fireEvent.change(screen.getByLabelText('Semana dos pagamentos'),{target:{value:'2026-12-01'}});
  fireEvent.change(screen.getByLabelText('Entregador dos pagamentos'),{target:{value:'c'}});
  await waitFor(() => expect(rpc).toHaveBeenCalledWith('read_courier_month',{p_courier_id:'c',p_month:'2026-11-01'}));
  expect(rpc).toHaveBeenCalledWith('read_courier_deductions',{p_courier_id:'c',p_month:'2026-12-01'});
  fireEvent.change(screen.getByLabelText('Período dos pagamentos'),{target:{value:'month'}});
  expect(screen.getByLabelText('Mês dos pagamentos')).toHaveValue('2026-12');
  expect(await screen.findByRole('button',{name:'Marcar pago'})).toBeInTheDocument();
 });
});
