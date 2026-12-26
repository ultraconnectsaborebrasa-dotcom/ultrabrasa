import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourierDeliveryExperience } from '@/components/pdv/CourierDeliveryExperience';
import { OrderAttentionBadges } from '@/components/pdv/OrderAttentionBadges';
import { courierDeliveryQueue } from '@/lib/courier-route';
import { emptyDelivery, type Delivery, type DeliveryRoute } from '@/lib/delivery';

vi.mock('@/components/pdv/CourierOperationsPanel', () => ({ CourierOperationsPanel: () => <div>Operação do mapa</div> }));
vi.mock('@/components/pdv/DeliveryPaymentDialog', () => ({ DeliveryPaymentDialog: () => null }));

const route = (id: string, minute: number, courier_id: string | null = 'courier-1'): DeliveryRoute => ({ id, name: `Entregas ${id}`, courier_id, created_at: `2026-12-25T22:${String(minute).padStart(2, '0')}:00+00:00`, origin: 'Base', distance_meters: null, duration_seconds: null });
const routes = [route('r1', 1), route('r2', 2), route('r3', 3)];
const delivery = (id: string, route_id: string, patch: Partial<Delivery> = {}): Delivery => ({
  id, order_id: `order-${id}`, number: Number(id.slice(1)) + 100, customer: `Cliente ${id}`, phone: '',
  address: { ...emptyDelivery().address, street: `Rua ${id}`, number: '1', neighborhood: 'Centro' },
  created_at: '2026-12-25T22:00:00Z', delivered_at: null, status: 'Pronto para entrega', route_id, position: 1, courier_id: 'courier-1',
  total: 19.9, due: 0, payment_method: 'Pix', payment_status: 'Pago', change: null, problem: null, items: [{ name: 'Marmita', qty: 1 }], ...patch,
});
const three = () => [delivery('d3', 'r3'), delivery('d1', 'r1'), delivery('d2', 'r2')];
const ids = (rows: Delivery[]) => rows.map(row => row.id);

describe('fila única de entregas do entregador', () => {
  afterEach(cleanup);

  it('junta três entregas de três lotes em uma só ordem, sem mudar o lote de nenhuma', () => {
    const rows = three();
    expect(ids(courierDeliveryQueue(rows, routes))).toEqual(['d1', 'd2', 'd3']);
    expect(rows.map(row => row.route_id).sort()).toEqual(['r1', 'r2', 'r3']);
  });

  it('usa a sequência salva entre lotes e coloca o pedido novo no final', () => {
    const saved = [delivery('d1', 'r1', { courier_sequence: 3 }), delivery('d2', 'r2', { courier_sequence: 1 }), delivery('d3', 'r3', { courier_sequence: 2 })];
    expect(ids(courierDeliveryQueue(saved, routes))).toEqual(['d2', 'd3', 'd1']);
    // New stop in the oldest batch: no saved sequence yet, so it enters at the end.
    expect(ids(courierDeliveryQueue([delivery('d4', 'r1', { position: 2 }), ...saved], routes))).toEqual(['d2', 'd3', 'd1', 'd4']);
  });

  it('tira da fila a entrega concluída, cancelada ou transferida, sem duplicar', () => {
    const rows = [delivery('d1', 'r1', { courier_sequence: 1, status: 'Entregue' }), delivery('d2', 'r2', { courier_sequence: 2 }), delivery('d3', 'r3', { courier_sequence: 3, status: 'Cancelado' })];
    expect(ids(courierDeliveryQueue(rows, routes, 'courier-1'))).toEqual(['d2']);
    // Transfer: the stop now belongs to another courier's batch and its old sequence was cleared.
    const other = route('r9', 9, 'courier-2');
    const moved = [delivery('d2', 'r9', { courier_id: 'courier-2', courier_sequence: null }), delivery('d5', 'r1', { courier_sequence: 1 })];
    expect(ids(courierDeliveryQueue(moved, [...routes, other], 'courier-1'))).toEqual(['d5']);
    expect(ids(courierDeliveryQueue(moved, [...routes, other], 'courier-2'))).toEqual(['d2']);
  });

  function show(rows: Delivery[]) {
    const onReorder = vi.fn(async () => true), onStart = vi.fn();
    render(<CourierDeliveryExperience deliveries={rows} routes={routes} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={onStart} onDeliver={vi.fn()} onReorder={onReorder} onProblem={vi.fn(async () => true)} />);
    return { onReorder, onStart, list: screen.getByRole('region', { name: 'Escolher próxima entrega' }) };
  }

  it('mostra uma lista numerada única, sem abas de rota, e reordena entre lotes pelo entregador real', () => {
    const { onReorder, list } = show(three());
    expect(screen.queryByText(/Rota \d/)).toBeNull();
    expect(within(list).getAllByRole('listitem').map(item => item.textContent?.match(/#\d+/)?.[0])).toEqual(['#101', '#102', '#103']);
    fireEvent.keyDown(within(list).getByRole('button', { name: 'Reordenar pedido #103' }), { key: 'ArrowUp' });
    expect(onReorder).toHaveBeenCalledWith('courier-1', ['d1', 'd2', 'd3'], ['d1', 'd3', 'd2']);
  });

  it('inicia pelo lote real da entrega selecionada', () => {
    const { onStart, list } = show(three());
    fireEvent.click(within(list).getByRole('button', { name: /#102 · Cliente d2/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar entrega' }));
    expect(onStart).toHaveBeenCalledWith('r2');
  });

  it('bloqueia a reorganização enquanto houver chegada confirmada em qualquer lote', () => {
    const { list } = show([delivery('d1', 'r1'), delivery('d2', 'r2', { status: 'Em rota', arrived_at: '2026-12-25T22:30:00Z' }), delivery('d3', 'r3')]);
    for (const handle of within(list).getAllByRole('button', { name: /Reordenar pedido/ })) expect(handle).toBeDisabled();
    expect(screen.queryByText('Pedido #102')).not.toBeInTheDocument();
    fireEvent.click(within(list).getByRole('button', { name: /#102 · Cliente d2/ }));
    expect(screen.getByText('Pedido #102')).toBeInTheDocument();
  });
});


describe('quantidade de marmitas por cliente', () => {
  afterEach(cleanup);
  it('soma apenas marmitas do próprio pedido, sem refrigerantes', () => {
    render(<OrderAttentionBadges showMarmitaCount items={[{name:'Marmita churrasco',qty:2},{name:'Marmita frango',qty:1},{name:'Refrigerante',qty:4}]} />);
    expect(screen.getByText('3 marmitas')).toBeInTheDocument();
    expect(screen.queryByText('7 marmitas')).not.toBeInTheDocument();
  });
  it('mostra singular e não adiciona aviso em pedidos sem marmita ou em telas não habilitadas', () => {
    const {rerender}=render(<OrderAttentionBadges showMarmitaCount items={[{name:'Marmita',qty:1}]} />);
    expect(screen.getByText('1 marmita')).toBeInTheDocument();
    rerender(<OrderAttentionBadges showMarmitaCount items={[{name:'Hambúrguer',qty:2}]} />);
    expect(screen.queryByText(/marmita/)).not.toBeInTheDocument();
    rerender(<OrderAttentionBadges items={[{name:'Marmita',qty:2}]} />);
    expect(screen.queryByText(/marmita/)).not.toBeInTheDocument();
  });
});
