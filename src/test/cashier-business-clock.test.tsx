import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CashierCurrentShift, CashierDailySummary } from '@/components/pdv/CashierDailySummary';
import { dailySalesTotals } from '@/lib/sales-history';
import { brl, type Order } from '@/lib/pdv-store';

const at = (iso: string) => Date.parse(iso);
const moneyText = (amount: number) => brl(amount).replace(/\s/g, ' ');
const order = (id: string, paidAt: string, amount: number, patch: Partial<Order> = {}): Order => ({
  id, number: 1, type: 'Balcão', customer: '', items: [], note: '', discount: 0, fee: 0, serviceFee: false,
  status: 'retirado', paymentStatus: 'pago', payments: [{ method: 'Pix', amount }],
  createdAt: at(paidAt), paidAt: at(paidAt), ...patch,
});
const orders = [
  order('before', '2026-12-22T02:59:59Z', 1000),
  order('morning', '2026-12-22T18:59:59Z', 20),
  order('night', '2026-12-22T19:00:00Z', 35),
  order('stored', '2026-12-22T20:00:00Z', 10, { kitchen: { shiftId: 'm', shift: 'morning', number: 1, openedAt: 0 } }),
  order('cancelled', '2026-12-22T20:00:00Z', 100, { status: 'cancelado' }),
  order('open', '2026-12-22T20:00:00Z', 100, { status: 'aberta', paymentStatus: 'pendente' }),
  order('unverified', '2026-12-22T20:00:00Z', 100, { payments: [{ method: 'Pix', amount: 100, verification: 'unverified' }] }),
  order('staff', '2026-12-22T20:00:00Z', 100, { payments: [{ method: 'Descontar de funcionário', amount: 100 }] }),
  order('next', '2026-12-23T03:00:00Z', 70),
];

describe('turno automático e resumo diário', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-22T18:59:59Z')); });
  afterEach(() => { cleanup(); vi.useRealTimers(); });
  it('vira às 16h sem recarregar e volta à manhã à meia-noite', () => {
    render(<CashierCurrentShift />);
    expect(screen.getByRole('status')).toHaveTextContent('Manhã');
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByRole('status')).toHaveTextContent('Noite');
    vi.setSystemTime(new Date('2026-12-23T03:00:00Z'));
    fireEvent(window, new Event('focus'));
    expect(screen.getByRole('status')).toHaveTextContent('Manhã');
  });
  it('respeita o dia da Bahia, turno salvo e semântica de recebimento', () => {
    expect(dailySalesTotals(orders, '2026-12-22')).toEqual({
      total: { revenue: 65, count: 5 }, morning: { revenue: 30, count: 2 }, night: { revenue: 35, count: 3 },
    });
  });
  it('filtra valor e quantidade imediatamente, sem mudar o turno atual', () => {
    const { rerender } = render(<><CashierCurrentShift/><CashierDailySummary admin orders={orders}/></>);
    expect(screen.getByText(moneyText(65))).toBeInTheDocument();
    expect(screen.getByText('5')).toBeInTheDocument();
    const filter = screen.getByLabelText('Turno das vendas de hoje');
    fireEvent.change(filter, { target: { value: 'morning' } });
    expect(screen.getByText(moneyText(30))).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    fireEvent.change(filter, { target: { value: 'night' } });
    expect(screen.getByText(moneyText(35))).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Manhã');
    rerender(<><CashierCurrentShift/><CashierDailySummary admin orders={[...orders,order('new','2026-12-22T19:10:00Z',5)]}/></>);
    expect(screen.getByText(moneyText(40))).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
  });
  it('atualiza o dia automaticamente sem perder a seleção', () => {
    vi.setSystemTime(new Date('2026-12-23T02:59:59Z'));
    render(<CashierDailySummary admin orders={orders}/>);
    fireEvent.change(screen.getByLabelText('Turno das vendas de hoje'), { target: { value: 'morning' } });
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText(moneyText(70))).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();
    expect(screen.getByLabelText('Turno das vendas de hoje')).toHaveValue('morning');
  });
  it('não monta valores ou seletor para Caixa, mesmo que receba pedidos', () => {
    render(<><CashierCurrentShift/><CashierDailySummary admin={false} orders={orders}/></>);
    expect(screen.getByRole('status')).toHaveTextContent('Manhã');
    expect(screen.queryByLabelText('Turno das vendas de hoje')).not.toBeInTheDocument();
    expect(screen.queryByText('Vendas hoje')).not.toBeInTheDocument();
    expect(screen.queryByText('Pedidos')).not.toBeInTheDocument();
  });
});
