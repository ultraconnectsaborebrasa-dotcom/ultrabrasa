import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourierDeliveryExperience } from '@/components/pdv/CourierDeliveryExperience';
import { emptyDelivery, type Delivery, type DeliveryRoute } from '@/lib/delivery';

vi.mock('@/components/pdv/CourierOperationsPanel', () => ({ CourierOperationsPanel: () => <div>Operação do mapa</div> }));
vi.mock('@/components/pdv/DeliveryPaymentDialog', () => ({ DeliveryPaymentDialog: ({ onResolved, onClose }: { onResolved: (answer: string) => void; onClose: () => void }) => <div role="dialog" aria-label="Conferir recebimento"><button onClick={() => onResolved('payment_recorded')}>Confirmar que recebi e dar baixa</button><button onClick={() => onResolved('customer_paid')}>Cliente informou que já pagou · solicitar conferência</button><button onClick={() => onResolved('not_received')}>Não recebi · confirmar pagamento pendente</button><button onClick={onClose}>Voltar</button></div> }));
vi.mock('@/lib/confirm-action', () => ({ confirmAction: vi.fn(async () => true) }));

const route: DeliveryRoute = { id: 'route-1', name: 'Rota da manhã', courier_id: 'courier-1', created_at: '2026-11-19T12:00:00Z', origin: 'Base', distance_meters: null, duration_seconds: null };
const delivery = (id: string, position: number, status: Delivery['status']): Delivery => ({
  id, order_id: `order-${id}`, number: 100 + position, customer: `Cliente ${id}`, phone: '',
  address: { ...emptyDelivery().address, street: `Rua ${id}`, number: String(position), neighborhood: 'Centro', reference: 'Portão preto' },
  created_at: '2026-11-19T12:00:00Z', delivered_at: null, status, route_id: route.id, position, courier_id: route.courier_id,
  total: 19.9, due: 0, payment_method: 'Pix', payment_status: 'Pago', change: null, problem: null,
  items: [{ name: 'Marmita completa', qty: 1 }],
});

function renderExperience(status: Delivery['status'] = 'Pronto para entrega') {
  const onStart = vi.fn();
  const onDeliver = vi.fn();
  const onProblem = vi.fn(async () => true);
  render(<CourierDeliveryExperience deliveries={[delivery('a', 1, status), delivery('b', 2, status)]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={onStart} onDeliver={onDeliver} onProblem={onProblem} />);
  return { onStart, onDeliver, onProblem };
}

describe('aplicativo de entregas do motoboy', () => {
  afterEach(cleanup);

  it('mostra o pedido designado e as paradas antes de iniciar', () => {
    const { onStart } = renderExperience();
    expect(screen.getByText('PRÓXIMA PARADA')).toBeInTheDocument();
    expect(screen.getByText('Paradas da rota')).toBeInTheDocument();
    expect(screen.getAllByText('Referência: Portão preto').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar rota' }));
    expect(onStart).toHaveBeenCalledWith('route-1');
  });

  it('mantém a baixa manual na parada escolhida', async () => {
    const { onDeliver, onStart, onProblem } = renderExperience('Em rota');
    fireEvent.click(screen.getByRole('button', { name: /#102 · Cliente b/ }));
    expect(onDeliver).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
    expect(onProblem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.getByRole('button', { name: 'Finalizar entrega' })).toBeDisabled();
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.change(screen.getByRole('combobox', { name: 'Resposta sobre o recebimento' }), { target: { value: 'payment_recorded' } });
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar entrega' }));
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('b', 'payment_recorded'));
  });

  it('confirma chegada sem concluir a entrega', () => {
    const onArrived = vi.fn();
    render(<CourierDeliveryExperience deliveries={[delivery('a', 1, 'Em rota')]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onArrived={onArrived} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar chegada' }));
    expect(onArrived).toHaveBeenCalledWith('a');
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeInTheDocument();
  });
  it('exige resposta e permite informar não recebido sem lançar pagamento', async () => {
    const onDeliver = vi.fn();const onReceivePayment = vi.fn();
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onReceivePayment={onReceivePayment} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.queryByRole('button', { name: 'Finalizar entrega' })).not.toBeInTheDocument();
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Não recebi · confirmar pagamento pendente' }));
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar entrega' }));
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('a', 'not_received'));
    expect(onReceivePayment).not.toHaveBeenCalled();
  });
  it('envia relato de pagamento do cliente junto da finalização sem receber pelo motoboy', async () => {
    const onDeliver = vi.fn();const onReceivePayment = vi.fn();
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onReceivePayment={onReceivePayment} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cliente informou que já pagou · solicitar conferência' }));
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar entrega' }));
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('a', 'customer_paid'));
    expect(onReceivePayment).not.toHaveBeenCalled();
  });

  it('abre pagamento automaticamente e exige segunda confirmação após receber', async () => {
    const onDeliver = vi.fn();
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.getByRole('dialog', { name: 'Conferir recebimento' })).toBeInTheDocument();
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar que recebi e dar baixa' }));
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar entrega' }));
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('a', 'payment_recorded'));
  });

  it('registra recebimento sem alterar a etapa logística', async () => {
    const onReceivePayment = vi.fn();
    const unpaid = { ...delivery('a', 1, 'Em rota'), due: 19.9, payment_status: 'Pendente' };
    render(<CourierDeliveryExperience deliveries={[unpaid]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onReceivePayment={onReceivePayment} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: /Registrar recebimento/ }));
    await waitFor(() => expect(onReceivePayment).toHaveBeenCalledWith('order-a', 'Pix'));
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeInTheDocument();
  });

  it('mantém a parada com chegada confirmada até concluir ou registrar ocorrência', () => {
    const arrived = { ...delivery('a', 1, 'Em rota'), arrived_at: '2026-11-19T13:00:00Z' };
    render(<CourierDeliveryExperience deliveries={[arrived, delivery('b', 2, 'Em rota')]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    expect(screen.getByRole('button', { name: /#102 · Cliente b/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /#101 · Cliente a/ })).toBeEnabled();
  });

  it('mostra cada entrega finalizada com horário e detalhes, mesmo em uma rota ainda aberta', () => {
    const completed = { ...delivery('a', 1, 'Entregue'), delivered_at: '2026-12-07T16:50:48Z', created_at: '2026-12-07T16:00:00Z' };
    const open = { ...delivery('b', 2, 'Em rota'), delivered_at: null };
    render(<CourierDeliveryExperience deliveries={[completed, open]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Concluídas · 1' }));
    expect(screen.getByRole('heading', { name: 'Histórico de entregas' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
    expect(screen.getByText('#101 · Cliente a')).toBeInTheDocument();
    expect(screen.getByText(/Finalizada em .*13:50/)).toBeInTheDocument();
    expect(screen.queryByText('#102 · Cliente b')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('#101 · Cliente a'));
    expect(screen.getByText(/Rua a, 1/)).toBeInTheDocument();
    expect(screen.getByText('1× Marmita completa')).toBeInTheDocument();
  });
});
