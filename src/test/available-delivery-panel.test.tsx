import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AvailableDeliveryPanel } from '@/components/pdv/AvailableDeliveryPanel';
import type { Courier, Delivery } from '@/lib/delivery';
import type { CourierLiveLocation } from '@/lib/courier-operations';

const { locateMock, estimateMock } = vi.hoisted(() => ({ locateMock: vi.fn(), estimateMock: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({ useServerFn: (fn: unknown) => fn === 'locate-delivery' ? locateMock : estimateMock }));
vi.mock('@/lib/delivery-route.functions', () => ({ locateDeliveryOnMap: 'locate-delivery', estimateCourierDelivery: 'estimate-delivery' }));

const delivery: Delivery = {
  id: 'delivery-1', order_id: 'order-1', number: 900, customer: 'Cliente Teste', phone: '', created_at: '', delivered_at: null,
  address: { label: '', street: 'Rua Teste', number: '10', neighborhood: 'Centro', city: 'Eunápolis', state: 'BA', postalCode: '', complement: '', reference: '', latitude: '-16.35', longitude: '-39.57' },
  status: 'Pronto para entrega', route_id: null, position: 0, courier_id: null, total: null, due: null, payment_method: 'Pix', change: null, problem: null,
  items: [{ name: 'Marmita completa', qty: 1 }],
};
const couriers: Courier[] = [
  { id: 'near', name: 'Perto', phone: '', user_id: null, active: true, operational_status: 'available', initial_quantity: 20, remaining_quantity: 20, available_quantity: 20, product_name: 'Marmita completa' },
  { id: 'far', name: 'Longe', phone: '', user_id: null, active: true, operational_status: 'available', initial_quantity: 20, remaining_quantity: 20, available_quantity: 20, product_name: 'Marmita completa' },
];
const location = (courier_id: string, latitude: number, located_at: string): CourierLiveLocation => ({ courier_id, name: courier_id, latitude, longitude: -39.57, accuracy_meters: 10, located_at, consent_at: located_at });

function renderPanel(locations: CourierLiveLocation[], onAssign = vi.fn(), currentDelivery = delivery, customCouriers = couriers, onFocusDelivery = vi.fn()) {
  const client = new QueryClient();
  render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[currentDelivery]} couriers={customCouriers} locations={locations} baseAddress="Base Teste" selectedDeliveryId={currentDelivery.id} onFocusDelivery={onFocusDelivery} onLocated={vi.fn()} onAssign={onAssign} /></QueryClientProvider>);
  return onAssign;
}

describe('designação da entrega pelo motoboy mais próximo', () => {
  beforeEach(() => { vi.useRealTimers(); locateMock.mockReset(); estimateMock.mockReset(); });

  it('destaca o pedido urgente e permite alternar a urgência sem designar', () => {
    const urgent={...delivery,id:'delivery-2',number:901,urgent_at:'2026-12-20T14:45:00Z'};
    const toggle=vi.fn(), assign=vi.fn();
    const client=new QueryClient();
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery,urgent]} couriers={couriers} locations={[]} baseAddress="Base Teste" selectedDeliveryId={null} onFocusDelivery={vi.fn()} onLocated={vi.fn()} onAssign={assign} onUrgency={toggle}/></QueryClientProvider>);
    const list=screen.getByRole('region',{name:'Lista de pedidos prontos'});
    expect(within(list).getAllByRole('article')[0]).toHaveTextContent('#901');
    expect(within(list).getByText('URGENTE')).toBeVisible();
    const action=screen.getByRole('button',{name:'Remover urgência do pedido #901'});
    const details=action.closest('details');
    expect(details).not.toBeNull();
    expect(details).not.toHaveAttribute('open');
    details!.setAttribute('open',''); // JSDOM does not model native details visibility.
    fireEvent.click(action);
    expect(toggle).toHaveBeenCalledWith(urgent,false);
    expect(assign).not.toHaveBeenCalled();
  });

  it('seleciona e desmarca pedidos de um grupo individualmente', () => {
    const second={...delivery,id:'delivery-2',number:901};
    function Interactive(){
      const [ids,setIds]=useState<string[]>([]);
      return <AvailableDeliveryPanel deliveries={[delivery,second]} couriers={couriers} locations={[]} baseAddress="Base Teste" selectedDeliveryId={ids[0]??null} selectedDeliveryIds={ids} groupSelection={ids.length>1} onFocusDelivery={d=>setIds([d.id])} onSelectDeliveries={ds=>setIds(ds.map(d=>d.id))} onLocated={vi.fn()} onAssign={vi.fn()}/>;
    }
    render(<QueryClientProvider client={new QueryClient()}><Interactive/></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button',{name:/Centro.*Selecionar grupo/}));
    expect(screen.getByRole('button',{name:/#901 · Cliente Teste/})).toHaveAttribute('aria-pressed','true');
    fireEvent.click(screen.getByRole('button',{name:/#901 · Cliente Teste/}));
    expect(screen.getByRole('button',{name:/#901 · Cliente Teste/})).toHaveAttribute('aria-pressed','false');
    expect(screen.getByRole('button',{name:/#900 · Cliente Teste/})).toHaveAttribute('aria-pressed','true');
  });

  it('mostra o horário do pedido na Bahia e atualiza o tempo sem consultar serviços', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-20T15:08:00Z'));
    const panel = renderPanel([], vi.fn(), { ...delivery, created_at: '2026-12-20T14:40:00Z' });
    expect(screen.getByLabelText('Horário e tempo do pedido')).toHaveTextContent('Pedido às 11:40');
    expect(screen.getByText('Há 28 min')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText('Há 29 min')).toBeTruthy();
    expect(locateMock).not.toHaveBeenCalled();
    expect(estimateMock).not.toHaveBeenCalled();
    expect(panel).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('destaca o GPS mais próximo e designa exatamente a entrega selecionada', () => {
    const now = new Date().toISOString();
    const assign = renderPanel([location('far', -16.36, now), location('near', -16.35, now)]);
    expect(screen.getByText('Recomendado')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Designar Perto' }));
    expect(assign).toHaveBeenCalledWith('near', 'Base Teste', ['delivery-1']);
  });

  it('não recomenda um GPS desatualizado mesmo estando mais perto', () => {
    const fresh = new Date().toISOString();
    const stale = new Date(Date.now() - 10 * 60_000).toISOString();
    renderPanel([location('near', -16.35, stale), location('far', -16.36, fresh)]);
    const farCard = screen.getByRole('button', { name: 'Designar Longe' }).closest('article');
    const nearCard = screen.getByRole('button', { name: 'Designar Perto' }).closest('article');
    expect(farCard?.textContent).toContain('Recomendado');
    expect(nearCard?.textContent).toContain('GPS desatualizado');
    expect(nearCard?.textContent).not.toContain('Recomendado');
  });

  it('não recomenda motoboy sem estoque compatível', () => {
    const emptyCouriers = couriers.map(courier => ({ ...courier, remaining_quantity: 0, available_quantity: 0 }));
    const assign = renderPanel([location('near', -16.35, new Date().toISOString())], vi.fn(), delivery, emptyCouriers);
    expect(screen.queryByRole('button', { name: /Designar/ })).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it('designa hambúrguer sem carga para o entregador com ponto aberto', () => {
    const assign = vi.fn();
    const snack = { ...delivery, items: [{ name: 'Hambúrguer', qty: 2 }] };
    const driver = { ...couriers[0], id: 'near', name: 'Perto', phone: '', user_id: null, active: true, open_shift: true, remaining_quantity: null };
    renderPanel([], assign, snack, [driver]);
    fireEvent.click(screen.getByRole('button', { name: 'Designar Perto' }));
    expect(assign).toHaveBeenCalledWith('near', 'Base Teste', ['delivery-1']);
  });

  it('permite localizar uma saída que já está na rua sem oferecer nova designação', () => {
    const assign = renderPanel([], vi.fn(), { ...delivery, status: 'Em rota' });
    expect(screen.getByText('Entrega já na rua.', { exact: false })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Designar/ })).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it('mantém a designação disponível quando o Google bloqueia a localização', async () => {
    locateMock.mockRejectedValue(new Error('Geocoding API bloqueada; você ainda pode designar a entrega sem o mapa.'));
    const focus = vi.fn();
    const unlocated = { ...delivery, address: { ...delivery.address, latitude: '', longitude: '' } };
    const assign = renderPanel([], vi.fn(), unlocated, couriers, focus);
    fireEvent.click(screen.getByRole('button', { name: /#900 · Cliente Teste/ }));
    await waitFor(() => expect(focus).toHaveBeenCalledWith(unlocated));
    fireEvent.click(screen.getByRole('button', { name: 'Designar Perto' }));
    expect(assign).toHaveBeenCalledWith('near', 'Base Teste', ['delivery-1']);
  });

  it('designa todas as entregas selecionadas do mesmo bairro em uma única revisão', () => {
    const second = { ...delivery, id: 'delivery-2', order_id: 'order-2', number: 901 };
    const assign = vi.fn();
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery, second]} couriers={couriers} locations={[location('near', -16.35, new Date().toISOString())]} baseAddress="Base Teste" selectedDeliveryId={delivery.id} selectedDeliveryIds={[delivery.id, second.id]} onFocusDelivery={vi.fn()} onLocated={vi.fn()} onAssign={assign} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Designar 2 entregas para Perto' }));
    expect(assign).toHaveBeenCalledWith('near', 'Base Teste', ['delivery-1', 'delivery-2']);
    expect(locateMock).not.toHaveBeenCalled();
    expect(estimateMock).not.toHaveBeenCalled();
  });

  it('seleciona o grupo pelo bairro sem chamar a localização automática', () => {
    const select = vi.fn();
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery]} couriers={couriers} locations={[]} baseAddress="Base Teste" selectedDeliveryId={null} selectedDeliveryIds={[]} onFocusDelivery={vi.fn()} onSelectDeliveries={select} onLocated={vi.fn()} onAssign={vi.fn()} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: /Centro.*Selecionar grupo/ }));
    expect(select).toHaveBeenCalledWith([delivery]);
    expect(locateMock).not.toHaveBeenCalled();
  });

  it('seleciona bairros próximos do mesmo distrito oficial sem chamar o Google', () => {
    const select = vi.fn();
    const second = { ...delivery, id: 'delivery-2', order_id: 'order-2', number: 901, address: { ...delivery.address, neighborhood: 'Vivendas Costa Azul' } };
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery, second]} couriers={couriers} locations={[]} baseAddress="Base Teste" selectedDeliveryId={null} selectedDeliveryIds={[]} onFocusDelivery={vi.fn()} onSelectDeliveries={select} onLocated={vi.fn()} onAssign={vi.fn()} /></QueryClientProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Distrito 3 · Selecionar distrito' }));
    expect(select).toHaveBeenCalledWith([delivery, second]);
    expect(locateMock).not.toHaveBeenCalled();
    expect(estimateMock).not.toHaveBeenCalled();
  });

  it('conclui uma saída sem rota e sem designar um entregador', () => {
    const deliver = vi.fn();
    const assign = vi.fn();
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery]} couriers={couriers} locations={[]} baseAddress="Base Teste" selectedDeliveryId={null} onFocusDelivery={vi.fn()} onLocated={vi.fn()} onAssign={assign} onDeliverUnassigned={deliver} /></QueryClientProvider>);
    fireEvent.click(screen.getByText('Detalhes · #900'));
    fireEvent.click(screen.getByRole('button', { name: 'Marcar entrega #900 como entregue' }));
    expect(deliver).toHaveBeenCalledWith('delivery-1');
    expect(assign).not.toHaveBeenCalled();
  });

  it('abre a correção manual do ponto da entrega escolhida', () => {
    const edit = vi.fn();
    const client = new QueryClient();
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery]} couriers={couriers} locations={[]} baseAddress="Base Teste" selectedDeliveryId={delivery.id} onFocusDelivery={vi.fn()} onLocated={vi.fn()} onEditLocation={edit} onAssign={vi.fn()} /></QueryClientProvider>);
    fireEvent.click(screen.getByText('Detalhes · #900'));
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir ponto no mapa' }));
    expect(edit).toHaveBeenCalledWith(delivery);
  });
  it('embute a escolha no cartão e o segundo clique limpa sem consultar o mapa', () => {
    const client = new QueryClient();
    function Controlled() {
      const [ids, setIds] = useState<string[]>([]);
      return <AvailableDeliveryPanel deliveries={[delivery]} couriers={couriers} locations={[]} baseAddress="Base" selectedDeliveryId={ids[0] ?? null} selectedDeliveryIds={ids} onFocusDelivery={d => setIds([d.id])} onSelectDeliveries={ds => setIds(ds.map(d => d.id))} onLocated={vi.fn()} onAssign={vi.fn()} />;
    }
    render(<QueryClientProvider client={client}><Controlled/></QueryClientProvider>);
    const card = screen.getByRole('button', {name:/#900 · Cliente Teste/});
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed','true');
    expect(within(card.closest('article')!).getByRole('button',{name:'Designar Perto'})).toBeTruthy();
    fireEvent.click(card);
    expect(card).toHaveAttribute('aria-pressed','false');
    expect(screen.queryByRole('button',{name:'Designar Perto'})).toBeNull();
    expect(locateMock).not.toHaveBeenCalled();
    expect(estimateMock).not.toHaveBeenCalled();
  });

  it('mantém designação de grupo fora dos cartões e usa pendências e reservas existentes', () => {
    const client = new QueryClient();
    const second = {...delivery,id:'delivery-2',number:901};
    const assigned = {...delivery,id:'assigned',courier_id:'near',route_id:'route',status:'Em rota' as const};
    render(<QueryClientProvider client={client}><AvailableDeliveryPanel deliveries={[delivery,second]} rankingDeliveries={[delivery,second,assigned]} couriers={couriers} locations={[]} baseAddress="Base" selectedDeliveryId={delivery.id} selectedDeliveryIds={[delivery.id,second.id]} groupSelection onFocusDelivery={vi.fn()} onLocated={vi.fn()} onAssign={vi.fn()}/></QueryClientProvider>);
    const strip = screen.getByLabelText('Designar grupo');
    const button = within(strip).getByRole('button',{name:/Designar.*Perto/});
    expect(button).toHaveTextContent('1 pendente(s) · 19 livres');
    expect(within(screen.getByRole('region',{name:'Lista de pedidos prontos'})).queryByRole('button',{name:/Designar.*Perto/})).toBeNull();
    expect(locateMock).not.toHaveBeenCalled();
  });

  it('bloqueia a designação enquanto estiver salvando e estima somente por clique', async () => {
    const client = new QueryClient();
    const assign = vi.fn();
    const props = {deliveries:[delivery],couriers,locations:[location('near',-16.35,new Date().toISOString())],baseAddress:'Base',selectedDeliveryId:delivery.id,onFocusDelivery:vi.fn(),onLocated:vi.fn(),onAssign:assign};
    const {rerender} = render(<QueryClientProvider client={client}><AvailableDeliveryPanel {...props} busy/></QueryClientProvider>);
    expect(screen.getByRole('button',{name:'Designar Perto'})).toBeDisabled();
    expect(estimateMock).not.toHaveBeenCalled();
    rerender(<QueryClientProvider client={client}><AvailableDeliveryPanel {...props}/></QueryClientProvider>);
    estimateMock.mockResolvedValue([{courierId:'near',distanceMeters:1000,durationSeconds:180}]);
    fireEvent.click(screen.getByRole('button',{name:'Calcular tempo real'}));
    await waitFor(()=>expect(screen.getByText(/3 min por vias/)).toBeTruthy());
    expect(estimateMock).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

});
