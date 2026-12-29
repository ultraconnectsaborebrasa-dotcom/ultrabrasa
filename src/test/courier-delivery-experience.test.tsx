import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourierDeliveryExperience } from '@/components/pdv/CourierDeliveryExperience';
import { emptyDelivery, type Delivery, type DeliveryRoute } from '@/lib/delivery';

vi.mock('@/components/pdv/CourierOperationsPanel', () => ({ CourierOperationsPanel: () => <div>Operação do mapa</div> }));
vi.mock('@/components/pdv/DeliveryPaymentDialog', () => ({ DeliveryPaymentDialog: ({ onResolved, onClose }: { onResolved: (answer: string) => void; onClose: () => void }) => <div role="dialog" aria-label="Conferir recebimento"><button onClick={() => onResolved('payment_recorded')}>Confirmar que recebi e dar baixa</button><button onClick={() => onResolved('customer_paid')}>Cliente informou que já pagou · solicitar conferência</button><button onClick={onClose}>Voltar</button></div> }));
vi.mock('@/lib/confirm-action', () => ({ confirmAction: vi.fn(async () => true) }));
vi.mock('@/components/pdv/CourierDirectSaleDialog', () => ({ CourierDirectSaleDialog: ({ free, onClose }: { free: number; onClose: () => void }) => <div role="dialog" aria-label="Venda de marmita"><span>{free} disponíveis para venda</span><button onClick={onClose}>Fechar venda</button></div> }));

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

function openDelivery(number = 101) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`#${number} · Cliente`) }));
}

describe('aplicativo de entregas do motoboy', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); });

  it('avisa a urgência sem mudar a sequência manual do entregador', () => {
    const first = delivery('a', 1, 'Em rota');
    const urgent = {...delivery('b', 2, 'Em rota'), urgent_at:'2026-11-19T12:05:00Z'};
    render(<CourierDeliveryExperience deliveries={[first,urgent]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={vi.fn()} onProblem={vi.fn(async()=>true)}/>);
    const list = screen.getByRole('region',{name:'Escolher próxima entrega'});
    expect(within(list).getAllByRole('listitem').map(li=>li.getAttribute('data-route-stop'))).toEqual(['a','b']);
    expect(within(list).getByRole('button',{name:/#102 · Cliente b/})).toHaveTextContent('URGENTE');
    openDelivery(102);
    expect(screen.getByRole('article',{name:'Detalhes da entrega #102'})).toHaveTextContent('Prioridade da loja');
  });

  it('oferece o botão compacto de venda com a quantidade livre e bloqueia a venda sem estoque', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-19T14:00:00Z'));
    const courier = { id: 'courier-1', name: 'Entregador', phone: '', user_id: 'user-1', active: true, remaining_quantity: 5 };
    const props = { deliveries: [delivery('a', 1, 'Em rota')], routes: [route], busy: false, loading: false, refreshing: false, error: '', onRefresh: vi.fn(), onStart: vi.fn(), onDeliver: vi.fn(), onProblem: vi.fn(async () => true) };
    const { rerender } = render(<CourierDeliveryExperience {...props} couriers={[courier]} />);
    expect(screen.getByText('4 livres para vender')).toBeVisible();
    const sell = screen.getByRole('button', { name: 'Vender marmita' });
    expect(sell).not.toHaveClass('w-full');
    fireEvent.click(sell);
    expect(screen.getByRole('dialog', { name: 'Venda de marmita' })).toHaveTextContent('4 disponíveis para venda');
    fireEvent.click(screen.getByRole('button', { name: 'Fechar venda' }));
    rerender(<CourierDeliveryExperience {...props} couriers={[{ ...courier, remaining_quantity: 1 }]} />);
    expect(screen.getByText('0 livres para vender')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Vender marmita' })).toBeDisabled();
  });

  it('mostra o pedido designado e as paradas antes de iniciar', () => {
    const { onStart } = renderExperience();
    expect(screen.getByText('Entregas pendentes · 2')).toBeInTheDocument();
    expect(screen.queryByText('Itens do pedido')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Iniciar entrega' })).not.toBeInTheDocument();
    expect(screen.queryByText('Referência: Portão preto')).not.toBeInTheDocument();
    openDelivery();
    expect(screen.getByText('Referência: Portão preto')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Escolher próxima entrega' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Iniciar entrega' }));
    expect(onStart).toHaveBeenCalledWith('route-1');
  });

  it('mostra o endereço completo e a referência dentro do cartão da parada', () => {
    const stop = delivery('a', 1, 'Pronto para entrega');
    stop.address = { ...stop.address, complement: 'Casa B', city: 'Eunápolis', state: 'BA', postalCode: '45820-000' };
    render(<CourierDeliveryExperience deliveries={[stop]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    const card = screen.getByRole('button', { name: /#101 · Cliente a/ });
    expect(card).toHaveTextContent('Rua a, 1, Casa B, Centro, Eunápolis, BA, 45820-000');
    expect(card).not.toHaveTextContent('Referência: Portão preto');
    fireEvent.click(card);
    expect(screen.getByText('Referência: Portão preto')).toBeInTheDocument();
  });

  it('abre o WhatsApp do pedido correto com uma solicitação de GPS sem alterar a rota', () => {
    const open = vi.spyOn(window, 'open').mockImplementation(() => null);
    const onStart = vi.fn(), onDeliver = vi.fn(), onReorder = vi.fn(async () => true);
    try {
      const first = {...delivery('a', 1, 'Em rota'), phone: '(73) 99999-0001'};
      const second = {...delivery('b', 2, 'Em rota'), phone: '(73) 99999-0002'};
      const missing = delivery('c', 3, 'Em rota');
      render(<CourierDeliveryExperience deliveries={[first, second, missing]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={onStart} onDeliver={onDeliver} onReorder={onReorder} onProblem={vi.fn(async () => true)}/>);
      const list = screen.getByRole('region', {name:'Escolher próxima entrega'});
      expect(within(list).queryByRole('button',{name:'Pedir localização do cliente do pedido #102'})).not.toBeInTheDocument();
      openDelivery(102);
      fireEvent.click(screen.getByRole('button',{name:'Pedir localização do cliente do pedido #102'}));
      expect(open).toHaveBeenCalledOnce();
      const url = new URL(open.mock.calls[0]?.[0] as string);
      expect(url.origin + url.pathname).toBe('https://wa.me/5573999990002');
      expect(url.searchParams.get('text')).toContain('Sou o entregador da Ultrabrasa');
      expect(url.searchParams.get('text')).toContain('sua localização atual');
      expect(screen.queryByRole('button',{name:'Pedir localização do cliente do pedido #103'})).not.toBeInTheDocument();
      expect(screen.getByText('Pedido #102')).toBeInTheDocument();
      expect(onStart).not.toHaveBeenCalled();
      expect(onDeliver).not.toHaveBeenCalled();
      expect(onReorder).not.toHaveBeenCalled();
    } finally { open.mockRestore(); }
  });

  it('resume avisos de refrigerante e observação na lista e revela o conteúdo na entrega', () => {
    const stop = { ...delivery('a', 1, 'Em rota'), note: 'Sem cebola', items: [{ name: 'Marmita', qty: 1 }, { name: 'Coca-Cola 350ml', qty: 2 }] };
    render(<CourierDeliveryExperience deliveries={[stop]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    const card = screen.getByRole('button', { name: /#101 · Cliente a/ });
    expect(card).toHaveTextContent('Tem observação');
    expect(card).toHaveTextContent('Refrigerante · 2');
    expect(card).not.toHaveTextContent('Sem cebola');
    expect(card).not.toHaveTextContent('Coca-Cola 350ml');
    openDelivery();
    expect(screen.getByText('Sem cebola')).toBeVisible();
    expect(screen.getAllByText(/Coca-Cola 350ml/).length).toBeGreaterThan(0);
  });

  it('mostra o horário de criação e atualiza a espera localmente', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-19T12:20:00Z'));
    renderExperience();
    const first = screen.getByRole('button', { name: /#101 · Cliente a/ });
    expect(first).toHaveTextContent('Pedido às 09:00');
    expect(first).toHaveTextContent('Há 20 min');
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(first).toHaveTextContent('Há 21 min');
  });

  it('solicita uma única ordem compartilhada e usa a sequência confirmada pelo servidor', () => {
    const onDeliver = vi.fn(), onStart = vi.fn(), onReorder = vi.fn(async () => true);
    const recent = { ...delivery('a', 1, 'Em rota'), created_at: '2026-11-19T12:10:00Z' };
    const older = { ...delivery('b', 2, 'Em rota'), created_at: '2026-11-19T12:00:00Z' };
    const props = { routes:[route], couriers:[], busy:false, loading:false, refreshing:false, error:'', onRefresh:vi.fn(), onStart, onDeliver, onReorder, onProblem:vi.fn(async () => true) };
    const { rerender } = render(<CourierDeliveryExperience {...props} deliveries={[recent,older]}/>);
    expect(screen.queryByRole('combobox', { name: 'Organizar lista' })).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('button',{name:'Reordenar pedido #102'}), {key:'ArrowUp'});
    expect(onReorder).toHaveBeenCalledWith(route.courier_id, ['a','b'], ['b','a']);
    expect(screen.queryByText('Itens do pedido')).not.toBeInTheDocument();
    rerender(<CourierDeliveryExperience {...props} deliveries={[{...recent,position:2},{...older,position:1}]}/>);
    expect(within(screen.getByRole('region', {name:'Escolher próxima entrega'})).getAllByRole('listitem')[0]).toHaveTextContent('#102');
    expect(onStart).not.toHaveBeenCalled();
    expect(onDeliver).not.toHaveBeenCalled();
    rerender(<CourierDeliveryExperience {...props} deliveries={[recent,{...older,arrived_at:'2026-11-19T12:15:00Z'}]}/>);
    expect(screen.getByRole('button',{name:'Reordenar pedido #102'})).toBeDisabled();
    expect(screen.getByRole('button',{name:/#102 · Cliente b/})).toHaveTextContent('Chegada confirmada');
  });

  it('mostra os detalhes somente ao abrir e permite voltar sem iniciar ou concluir', () => {
    const { onStart, onDeliver } = renderExperience('Em rota');
    expect(screen.queryByText('Pagamento')).not.toBeInTheDocument();
    openDelivery(102);
    expect(screen.getByText('Pedido #102')).toBeVisible();
    expect(screen.getByText('Pagamento')).toBeVisible();
    expect(screen.queryByRole('button', { name: /#101 · Cliente a/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Todas as entregas' }));
    expect(screen.getByRole('button', { name: /#101 · Cliente a/ })).toBeVisible();
    expect(screen.queryByText('Pagamento')).not.toBeInTheDocument();
    expect(onStart).not.toHaveBeenCalled();
    expect(onDeliver).not.toHaveBeenCalled();
  });

  it('mantém a baixa manual na parada escolhida', async () => {
    const { onDeliver, onStart, onProblem } = renderExperience('Em rota');
    fireEvent.click(screen.getByRole('button', { name: /#102 · Cliente b/ }));
    expect(onDeliver).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
    expect(onProblem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.queryByRole('combobox', { name: 'Resposta sobre o recebimento' })).not.toBeInTheDocument();
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('b', 'payment_recorded'));
  });

  it('retorna à lista quando a entrega selecionada aparece como concluída no servidor', () => {
    const onDeliver = vi.fn();
    const props = { routes:[route], couriers:[], busy:false, loading:false, refreshing:false, error:'', onRefresh:vi.fn(), onStart:vi.fn(), onDeliver, onProblem:vi.fn(async () => true) };
    const a = delivery('a', 1, 'Em rota');
    const b = delivery('b', 2, 'Em rota');
    const { rerender } = render(<CourierDeliveryExperience {...props} deliveries={[a,b]}/>);
    fireEvent.click(screen.getByRole('button',{name:/#101 · Cliente a/}));
    rerender(<CourierDeliveryExperience {...props} deliveries={[{...a,status:'Entregue'},b]}/>);
    expect(screen.getByRole('button',{name:/#102 · Cliente b/})).toBeVisible();
    expect(screen.queryByRole('heading',{name:'Cliente b'})).not.toBeInTheDocument();
    openDelivery(102);
    expect(screen.getByRole('heading',{name:'Cliente b'})).toBeVisible();
    expect(onDeliver).not.toHaveBeenCalled();
  });

  it('confirma chegada sem concluir a entrega', () => {
    const onArrived = vi.fn();
    render(<CourierDeliveryExperience deliveries={[delivery('a', 1, 'Em rota')]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onArrived={onArrived} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    openDelivery();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar chegada' }));
    expect(onArrived).toHaveBeenCalledWith('a');
    expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toBeInTheDocument();
  });
  it('voltar sem confirmar recebimento não finaliza a entrega', () => {
    const onDeliver = vi.fn();const onReceivePayment = vi.fn();
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onReceivePayment={onReceivePayment} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    openDelivery();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.queryByRole('button', { name: 'Finalizar entrega' })).not.toBeInTheDocument();
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.queryByRole('button', { name: 'Finalizar entrega' })).not.toBeInTheDocument();
    expect(onDeliver).not.toHaveBeenCalled();
    expect(onReceivePayment).not.toHaveBeenCalled();
  });
  it('envia relato de pagamento do cliente junto da finalização sem receber pelo motoboy', async () => {
    const onDeliver = vi.fn();const onReceivePayment = vi.fn();
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onReceivePayment={onReceivePayment} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    openDelivery();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cliente informou que já pagou · solicitar conferência' }));
    expect(screen.queryByRole('option', { name: /Não recebi/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Finalizar entrega' })).not.toBeInTheDocument();
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('a', 'customer_paid'));
    expect(onReceivePayment).not.toHaveBeenCalled();
  });

  it('conclui diretamente após salvar o recebimento sem segunda confirmação', async () => {
    const onDeliver = vi.fn();
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    openDelivery();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    expect(screen.getByRole('dialog', { name: 'Conferir recebimento' })).toBeInTheDocument();
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar que recebi e dar baixa' }));
    expect(screen.queryByRole('button', { name: 'Finalizar entrega' })).not.toBeInTheDocument();
    await waitFor(() => expect(onDeliver).toHaveBeenCalledWith('a', 'payment_recorded'));
  });

  it('mantém resposta salva e permite repetir somente a conclusão quando ela falha', async () => {
    const onDeliver = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<CourierDeliveryExperience deliveries={[{ ...delivery('a', 1, 'Em rota'), due: 19.9 }]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onDeliver={onDeliver} onProblem={vi.fn(async () => true)} />);
    openDelivery();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar entrega' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar que recebi e dar baixa' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Tentar concluir entrega novamente' })).toBeEnabled());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tentar concluir entrega novamente' }));
    await waitFor(() => expect(onDeliver).toHaveBeenCalledTimes(2));
    expect(onDeliver).toHaveBeenNthCalledWith(2, 'a', 'payment_recorded');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Tentar concluir entrega novamente' })).not.toBeInTheDocument());
  });

  it('registra recebimento sem alterar a etapa logística', async () => {
    const onReceivePayment = vi.fn();
    const unpaid = { ...delivery('a', 1, 'Em rota'), due: 19.9, payment_status: 'Pendente' };
    render(<CourierDeliveryExperience deliveries={[unpaid]} routes={[route]} couriers={[]} busy={false} loading={false} refreshing={false} error="" onRefresh={vi.fn()} onStart={vi.fn()} onReceivePayment={onReceivePayment} onDeliver={vi.fn()} onProblem={vi.fn(async () => true)} />);
    openDelivery();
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
