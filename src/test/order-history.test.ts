import { describe, expect, it } from 'vitest';
import { orderTimeline, paymentHow, rankHistoryOrders, validHistoryQuery, type HistoryOrder } from '@/lib/order-history';

const base: HistoryOrder = {
  id: 'o1', number: 1477, kitchenNumber: 3, kitchenShift: 'night', type: 'Delivery', tableNumber: null, customer: 'Luana', customerPhone: '5573999990000',
  status: 'entregue', paymentStatus: 'pago', createdAt: 1000, paidAt: 5000, sellerName: 'Andressa', source: 'desktop', note: '', address: null,
  items: [{ name: 'Marmita', qty: 2, price: 19.9, note: '' }], discount: 0, fee: 0, extraFee: 0, serviceAmount: 0, total: 39.8, balanceDue: 0, refundDue: 0,
  invoiceIssued: false, invoiceNumber: null, paidByName: 'Janaina', payments: [], cancel: null, edits: [], adjustments: [], delivery: null, receipts: [],
};
const payment = { method: 'Pix', amount: 39.8, at: 5000, byName: 'Janaina', courierName: null, employeeName: null, origin: null, verification: null };

describe('busca do histórico de pedidos', () => {
  it('aceita número do pedido, telefone e nome, e recusa buscas curtas demais', () => {
    expect(validHistoryQuery('7')).toBe(true);
    expect(validHistoryQuery('#1477')).toBe(true);
    expect(validHistoryQuery('(73) 9994')).toBe(true);
    expect(validHistoryQuery('Lu')).toBe(true);
    expect(validHistoryQuery('L')).toBe(false);
    expect(validHistoryQuery('   ')).toBe(false);
    expect(validHistoryQuery('+55 7')).toBe(false);
  });

  it('coloca primeiro o pedido com o número exato pesquisado', () => {
    const other = { ...base, id: 'o2', number: 900, kitchenNumber: 55, customerPhone: '5573991477000' };
    expect(rankHistoryOrders([other, base], '1477').map(order => order.id)).toEqual(['o1', 'o2']);
    expect(rankHistoryOrders([other, base], 'luana').map(order => order.id)).toEqual(['o2', 'o1']);
  });

  it('diz como a baixa foi feita', () => {
    expect(paymentHow(payment)).toBe('Recebido na loja');
    expect(paymentHow({ ...payment, courierName: 'Daniel' })).toBe('Recebido pelo entregador Daniel');
    expect(paymentHow({ ...payment, verification: 'unverified' })).toBe('Recebido na loja · comprovante não verificado');
    expect(paymentHow({ ...payment, origin: 'employee_consumption', employeeName: 'Ana', courierName: 'Daniel' })).toBe('Descontado de funcionário: Ana');
  });

  it('mostra em ordem quem criou, editou, deu baixa e cancelou', () => {
    const timeline = orderTimeline({
      ...base, status: 'cancelado', payments: [payment],
      edits: [{ at: 3000, byName: 'Caixa 1', before: [{ name: 'Marmita', qty: 1 }], after: [{ name: 'Marmita', qty: 2 }, { name: 'Coca', qty: 1 }] }],
      adjustments: [{ at: 4000, byName: 'Janaina', discount: 6, extra: 0, oldDiscount: 0, oldExtra: 0 }],
      cancel: { reason: 'Cliente desistiu', at: 9000, byName: 'Admin', hadPayment: true },
    });
    expect(timeline.map(event => event.title)).toEqual(['Pedido criado', 'Comanda editada', 'Valor ajustado', expect.stringContaining('Baixa · Pix'), 'Pedido cancelado']);
    expect(timeline[0]).toMatchObject({ by: 'Andressa', detail: 'Computador' });
    expect(timeline[1]).toMatchObject({ by: 'Caixa 1', detail: '+1 Marmita, +1 Coca' });
    expect(timeline[2]?.detail).toContain('Desconto de');
    expect(timeline[3]).toMatchObject({ by: 'Janaina', detail: 'Recebido na loja' });
    expect(timeline[4]).toMatchObject({ by: 'Admin', tone: 'danger' });
    expect(timeline[4]?.detail).toBe('Motivo: Cliente desistiu · tinha pagamento: conferir devolução');
  });

  it('usa o horário do pagamento da comanda quando a baixa antiga não tem horário e ignora eventos internos sem mudança', () => {
    const timeline = orderTimeline({
      ...base, payments: [{ ...payment, at: null, byName: null, courierName: 'Daniel' }],
      delivery: { status: 'Entregue', courierName: 'Daniel', departedAt: null, arrivedAt: null, deliveredAt: new Date(6000).toISOString(), problem: null, customerPaidReportedAt: null, receiptAnswer: null, receiptAnsweredAt: null,
        events: [
          { event: 'delivery_visibility_changed', at: new Date(2000).toISOString(), byName: 'X', fromCourier: null, toCourier: null, previousStatus: 'Pronto', newStatus: 'Pronto' },
          { event: 'assigned', at: new Date(2500).toISOString(), byName: 'Janaina', fromCourier: null, toCourier: 'Daniel', previousStatus: null, newStatus: null },
        ] },
    });
    expect(timeline.map(event => event.title)).toEqual(['Pedido criado', 'Entrega designada', expect.stringContaining('Baixa · Pix'), 'Entrega concluída']);
    expect(timeline[2]).toMatchObject({ at: 5000, by: 'Janaina', detail: 'Recebido pelo entregador Daniel' });
  });
});
