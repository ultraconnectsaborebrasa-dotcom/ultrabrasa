import { describe, expect, it } from 'vitest';
import { courierDeliveryHistory, formatCourierDeliveryDateTime } from '@/lib/courier-delivery-history';
import { emptyDelivery, type Delivery } from '@/lib/delivery';

function delivery(id: string, patch: Partial<Delivery> = {}): Delivery {
  return {
    id, order_id: `order-${id}`, number: Number(id) || 1, customer: `Cliente ${id}`, phone: '5573999999999',
    address: { ...emptyDelivery().address, street: 'Rua das Palmeiras', number: id, neighborhood: 'Centro' },
    created_at: '2026-12-07T12:00:00Z', delivered_at: '2026-12-07T16:50:48Z', status: 'Entregue', route_id: 'route-1', position: 1,
    courier_id: 'courier-1', total: null, due: null, payment_method: undefined, change: null, problem: null, items: [], ...patch,
  };
}

describe('histórico de entregas do motoboy', () => {
  it('lista somente entregas concluídas, da mais recente para a mais antiga', () => {
    const older = delivery('1', { delivered_at: '2026-12-07T15:00:00Z' });
    const newer = delivery('2', { delivered_at: '2026-12-07T17:00:00Z' });
    const open = delivery('3', { status: 'Em rota', delivered_at: null });
    const cancelled = delivery('4', { status: 'Cancelado', delivered_at: null });
    expect(courierDeliveryHistory([older, open, newer, cancelled]).map(item => item.id)).toEqual(['2', '1']);
  });

  it('filtra pelo dia da conclusão no horário da loja, não pela criação', () => {
    const completed = delivery('645', { created_at: '2026-12-06T12:00:00Z', delivered_at: '2026-12-08T02:30:00Z' });
    expect(courierDeliveryHistory([completed], { day: '2026-12-07' })).toHaveLength(1);
    expect(courierDeliveryHistory([completed], { day: '2026-12-08' })).toHaveLength(0);
  });

  it('busca por número, cliente ou endereço sem limitar o histórico a uma rota fechada', () => {
    const completed = delivery('645', { customer: 'Ingrid', route_id: 'route-still-open' });
    expect(courierDeliveryHistory([completed], { query: '#645' })).toHaveLength(1);
    expect(courierDeliveryHistory([completed], { query: 'ingrid' })).toHaveLength(1);
    expect(courierDeliveryHistory([completed], { query: 'palmeiras' })).toHaveLength(1);
    expect(courierDeliveryHistory([completed], { query: 'outra pessoa' })).toHaveLength(0);
  });

  it('mostra o horário de conclusão em Eunápolis e identifica registros antigos sem horário', () => {
    expect(formatCourierDeliveryDateTime('2026-12-07T16:50:48Z')).toContain('13:50');
    expect(formatCourierDeliveryDateTime(null)).toBe('Horário não registrado');
  });
});
