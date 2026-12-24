import { describe, expect, it } from 'vitest';
import { kitchenNumber, kitchenOrderDate, kitchenOrderCompare, kitchenPrintLines, type KitchenIdentity } from '@/lib/kitchen-number';
import { printableKitchenOrder } from '@/lib/kitchen-print';
import { formatReceipt } from '@/services/thermalPrinter';
import type { Order } from '@/lib/pdv-store';

const kitchen: KitchenIdentity = { shiftId: 'shift-morning', shift: 'morning', number: 1, openedAt: 1796554800000 };
const order: Order = { id: 'order-900', number: 900, kitchen, type: 'Balcão', customer: 'Teste', items: [{ uid: 'item', productId: 'product', name: 'Hambúrguer', price: 20, qty: 1, note: 'Sem cebola' }], note: '', discount: 0, fee: 0, serviceFee: false, payments: [], status: 'cozinha', createdAt: 1796554801000 };

describe('identificação operacional da cozinha', () => {
  it('mostra a data da comanda, não a abertura antiga do turno', () => {
    expect(kitchenOrderDate({ kitchen, createdAt: Date.parse('2026-12-24T00:36:00Z') })).toBe('23/12/2026');
  });
  it('mantém a data histórica da comanda em vez da data atual', () => {
    expect(kitchenOrderDate({ kitchen, createdAt: Date.parse('2026-12-20T23:00:00Z') })).toBe('20/12/2026');
  });
  it('usa a abertura somente quando o pedido não tem data e não exibe datas inválidas', () => {
    expect(kitchenOrderDate({ kitchen })).toBe(kitchenOrderDate({ createdAt: kitchen.openedAt }));
    expect(kitchenOrderDate({})).toBeNull();
    expect(kitchenOrderDate({ createdAt: NaN })).toBeNull();
  });
  it('exibe 01, 02 e 03, sem limitar a sequência a dois dígitos', () => {
    expect([1, 2, 3, 100].map(number => kitchenNumber({ kitchen: { ...kitchen, number } }))).toEqual(['01', '02', '03', '100']);
  });
  it('não inventa identificação para pedidos antigos', () => {
    expect(kitchenNumber({})).toBeNull();
    expect(kitchenPrintLines({})).toEqual([]);
  });
  it('ordena a preparação pela sequência do turno', () => {
    expect([3, 1, 2].map(number => ({ kitchen: { ...kitchen, number }, createdAt: 0 })).sort(kitchenOrderCompare).map(o => o.kitchen.number)).toEqual([1, 2, 3]);
  });
  it('preserva o turno ao preparar a via de pedidos aceitos pelo WhatsApp', () => {
    const printable = printableKitchenOrder({ id: order.id, number: order.number, type: order.type, customer: order.customer, status: order.status, kitchen, items: order.items });
    expect(printable.kitchen).toEqual(kitchen);
    expect(printable.number).toBe(900);
  });
  it('reimprimir não consome nem altera a sequência', () => {
    expect(formatReceipt(order, 0, 42)).toEqual(formatReceipt(order, 0, 42));
    expect(order.kitchen?.number).toBe(1);
    expect(order.number).toBe(900);
  });
});