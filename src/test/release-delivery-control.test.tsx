import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReleaseDeliveryControl } from '@/components/pdv/ReleaseDeliveryControl';
import { emptyDelivery, type Delivery } from '@/lib/delivery';

const delivery: Delivery = { id: 'delivery-1', order_id: 'order-1', number: 900, customer: 'Cliente', phone: '', created_at: '', delivered_at: null, address: emptyDelivery().address, status: 'Em rota', route_id: 'route-1', position: 1, courier_id: 'old', total: 19.9, due: 0, payment_method: 'Pix', payment_status: 'Pago', change: 0, problem: null, items: [] };
describe('retirada para nova designação', () => {
  afterEach(cleanup);
  it('exige confirmação e envia somente a entrega selecionada', async () => {
    const onRelease = vi.fn(async () => true);
    render(<ReleaseDeliveryControl delivery={delivery} busy={false} onRelease={onRelease} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retirar pedido 900 do motoboy' }));
    expect(onRelease).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retirar e voltar à fila' }));
    await waitFor(() => expect(onRelease).toHaveBeenCalledWith(delivery));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
  it('manter com motoboy não retira a entrega', () => {
    const onRelease = vi.fn(async () => true);
    render(<ReleaseDeliveryControl delivery={delivery} busy={false} onRelease={onRelease} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retirar pedido 900 do motoboy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Manter com motoboy' }));
    expect(onRelease).not.toHaveBeenCalled();
  });
  it.each(['Entregue', 'Cancelado'] as const)('não permite retirar entrega %s', status => {
    render(<ReleaseDeliveryControl delivery={{ ...delivery, status }} busy={false} onRelease={vi.fn(async () => true)} />);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
  it('mantém confirmação aberta quando a operação falha', async () => {
    const onRelease = vi.fn(async () => false);
    render(<ReleaseDeliveryControl delivery={delivery} busy={false} onRelease={onRelease} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retirar pedido 900 do motoboy' }));
    fireEvent.click(screen.getByRole('button', { name: 'Retirar e voltar à fila' }));
    await waitFor(() => expect(onRelease).toHaveBeenCalledOnce());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});