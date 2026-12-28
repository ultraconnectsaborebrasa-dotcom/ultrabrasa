import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CourierOperationsPanel } from '@/components/pdv/CourierOperationsPanel';
import type { Delivery } from '@/lib/delivery';

vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({}),
  useQuery: () => ({ data: { base: null, locations: [], time_entries: [] }, dataUpdatedAt: 0 }),
}));
vi.mock('@tanstack/react-start', () => ({ useServerFn: () => vi.fn() }));
vi.mock('@/lib/delivery-route.functions', () => ({ calculateDeliveryRoute: vi.fn(), saveDeliveryMapPin: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  channel: () => ({ on: () => ({ subscribe: vi.fn() }) }), removeChannel: vi.fn(),
} }));
vi.mock('@/components/pdv/LiveDeliveryMap', () => ({ LiveDeliveryMap: () => null }));
vi.mock('@/components/pdv/AvailableDeliveryPanel', () => ({ AvailableDeliveryPanel: () => null }));

const delivery: Delivery = {
  id: 'delivery-time', order_id: 'order-time', number: 900, customer: 'Cliente Teste', phone: '',
  created_at: '2026-12-23T14:40:00Z', delivered_at: null, status: 'Em rota', route_id: 'route-time',
  courier_id: 'driver-time', position: 0, total: null, due: null, payment_method: 'Pix', change: null, problem: null,
  address: { label: '', street: 'Rua Teste', number: '10', neighborhood: 'Centro', city: 'Eunápolis', state: 'BA', postalCode: '', complement: '', reference: '', latitude: '', longitude: '' },
  items: [],
};

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('horário das entregas com motoboys disponíveis', () => {
  it('mostra o horário original e atualiza o tempo decorrido no cartão do motoboy', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-23T15:08:00Z'));
    render(<CourierOperationsPanel admin deliveries={[delivery]} routes={[]} couriers={[{ id: 'driver-time', name: 'Motoboy Teste', phone: '', user_id: null, active: true, open_shift: true, operational_status: 'available' }]} onAssign={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', {name:/Motoboy Teste.*Disponível/}));
    expect(screen.getByText('Entregas com Motoboy Teste')).toBeTruthy();
    expect(screen.getByText('11:40')).toBeTruthy();
    expect(screen.getByText('Há 28 min')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getByText('Há 29 min')).toBeTruthy();
  });
  it('mostra as ações mais usadas sem abrir detalhes e conserva a confirmação de retirada', () => {
    const edit = vi.fn();
    const driver = { id: 'driver-time', name:'Motoboy Teste', phone:'', user_id:null, active:true, open_shift:true, operational_status:'available' as const };
    const other = {...driver,id:'other',name:'Outro'};
    render(<CourierOperationsPanel admin deliveries={[delivery]} routes={[]} couriers={[driver,other]} onAssign={vi.fn()} onEditAddress={edit} onTransfer={vi.fn()} onRelease={vi.fn()} />);
    fireEvent.click(screen.getByRole('button',{name:/Motoboy Teste.*Disponível/}));
    const stop = within(screen.getByRole('list',{name:'Entregas com Motoboy Teste'}));
    fireEvent.click(stop.getByRole('button',{name:'Editar endereço'}));
    expect(edit).toHaveBeenCalledWith(delivery);
    expect(stop.getByRole('button',{name:'Corrigir ponto do pedido #900'})).toBeEnabled();
    expect(stop.getByRole('button',{name:'Transferir'})).toBeEnabled();
    fireEvent.click(stop.getByRole('button',{name:'Retirar pedido 900 do motoboy'}));
    expect(screen.getByRole('dialog')).toHaveTextContent('Não cancela a comanda');
  });

});