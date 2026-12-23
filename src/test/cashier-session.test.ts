import { describe, expect, it } from 'vitest';
import { cashAmountInput, cashierSessionSummary, defaultCashierShift, type CashierSession } from '@/lib/cashier-session';
import { saleShift, summarizeShifts, paidByName } from '@/lib/sales-history';
import type { Order } from '@/lib/pdv-store';

const at = (iso: string) => new Date(iso).getTime();
const order = (patch: Partial<Order> = {}): Order => ({ id: 'o1', number: 1, type: 'Balcão', customer: '', items: [{ uid: 'i', productId: 'p', name: 'Marmita', price: 20, qty: 1, note: '' }], note: '', discount: 0, fee: 0, serviceFee: false, payments: [{ method: 'Dinheiro', amount: 20, by: 'caixa-1', at: at('2026-12-22T15:00:00Z') }], status: 'retirado', paymentStatus: 'pago', createdAt: at('2026-12-22T14:50:00Z'), paidAt: at('2026-12-22T15:00:00Z'), ...patch });
const session = (patch: Partial<CashierSession> = {}): CashierSession => ({ id: 's', user_id: 'caixa-1', user_name: 'Lucas', shift_code: 'morning', opened_at: '2026-12-22T13:00:00Z', opening_amount: 100, closed_at: '2026-12-22T18:00:00Z', closing_amount: 115, abandoned: false, ...patch });

describe('conferência do caixa', () => {
  it('espera abertura mais o dinheiro baixado pelo próprio caixa no período', () => {
    const orders = [order(), order({ id: 'pix', payments: [{ method: 'Pix', amount: 50, by: 'caixa-1', at: at('2026-12-22T15:10:00Z') }] }), order({ id: 'outro', payments: [{ method: 'Dinheiro', amount: 30, by: 'caixa-2', at: at('2026-12-22T15:20:00Z') }] }), order({ id: 'depois', payments: [{ method: 'Dinheiro', amount: 40, by: 'caixa-1', at: at('2026-12-22T19:00:00Z') }] }), order({ id: 'cancelada', status: 'cancelado' })];
    expect(cashierSessionSummary(session(), orders)).toEqual({ cashReceived: 20, expected: 120, difference: -5 });
  });
  it('não calcula diferença enquanto o caixa não informa o fechamento', () => {
    expect(cashierSessionSummary(session({ closed_at: null, closing_amount: null }), [order()], at('2026-12-22T16:00:00Z'))).toEqual({ cashReceived: 20, expected: 120, difference: null });
  });
  it('aceita valor brasileiro e recusa vazio ou negativo', () => {
    expect([cashAmountInput('150,50'), cashAmountInput('0'), cashAmountInput(''), cashAmountInput('-5')]).toEqual([150.5, 0, null, null]);
  });
  it('sugere manhã antes das 16h de Eunápolis e noite depois', () => {
    expect([defaultCashierShift(new Date('2026-12-22T18:59:00Z')), defaultCashierShift(new Date('2026-12-22T19:00:00Z'))]).toEqual(['morning', 'night']);
  });
});

describe('valores por turno', () => {
  it('usa o turno da comanda e, sem turno, o horário: antes das 16h é manhã', () => {
    const night = order({ id: 'n', kitchen: { shiftId: 'k', shift: 'night', number: 1, openedAt: 0 } });
    const legacyMorning = order({ id: 'm', paidAt: at('2026-12-22T18:59:00Z') });
    const legacyNight = order({ id: 'l', paidAt: at('2026-12-22T19:00:00Z') });
    expect([night, legacyMorning, legacyNight].map(saleShift)).toEqual(['night', 'morning', 'night']);
  });
  it('soma recebidos de cada turno sem contar consumo de funcionário', () => {
    const morning = order();
    const night = order({ id: 'n', paidAt: at('2026-12-22T22:00:00Z'), payments: [{ method: 'Pix', amount: 35 }] });
    const staff = order({ id: 'f', paidAt: at('2026-12-22T22:10:00Z'), payments: [{ method: 'Descontar de funcionário', amount: 18 }] });
    expect(summarizeShifts([morning, night, staff]).map(s => [s.label, s.count, s.revenue])).toEqual([['Manhã', 1, 20], ['Noite', 2, 35]]);
  });
});

describe('quem deu baixa', () => {
  it('mostra o nome gravado na baixa e, em comandas antigas, o cadastro de quem registrou', () => {
    const names = new Map([['u1', 'Lucas']]);
    expect(paidByName(order({ paidByName: 'Ana' }), names)).toBe('Ana');
    expect(paidByName(order({ payments: [{ method: 'Pix', amount: 20, byName: 'Bia' }] }), names)).toBe('Bia');
    expect(paidByName(order({ payments: [{ method: 'Pix', amount: 20 }], cashierId: 'u1' }), names)).toBe('Lucas');
    expect(paidByName(order({ payments: [{ method: 'Pix', amount: 20 }] }), names)).toBeNull();
  });
});
