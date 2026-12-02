import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeliveryFields } from '@/components/pdv/DeliveryFields';
import { emptyDelivery, type DeliveryInput } from '@/lib/delivery';

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
const address = { ...emptyDelivery().address, street: 'Rua das Flores', number: '25', neighborhood: 'Centro', complement: 'Casa azul', reference: 'Ao lado da praça' };
const rows = [{ id: 'saved-1', name: 'Cliente anterior', address }];

function Form({ phone = '73999990001', onCustomerChange = vi.fn() }: { phone?: string; onCustomerChange?: (name: string) => void }) {
  const [value, setValue] = useState<DeliveryInput>({ ...emptyDelivery(), paymentMethod: 'Dinheiro', cashFor: '100', chargeDeliveryFee: true });
  return <><DeliveryFields phone={phone} value={value} onChange={setValue} onCustomerChange={onCustomerChange}/><output data-testid="delivery-value">{JSON.stringify(value)}</output></>;
}

describe('endereços anteriores pelo WhatsApp', () => {
  beforeEach(() => rpc.mockReset().mockResolvedValue({ data: rows, error: null }));
  afterEach(cleanup);

  it('busca pelo telefone sem preencher o endereço até a equipe escolher', async () => {
    render(<Form />);
    await screen.findByRole('combobox', { name: 'Escolher endereço salvo' });
    expect(rpc).toHaveBeenCalledWith('lookup_delivery_addresses', { phone_query: '73999990001' });
    expect(JSON.parse(screen.getByTestId('delivery-value').textContent ?? '{}').address.street).toBe('');
  });

  it('preenche o endereço completo e o nome sem mudar pagamento, troco ou taxa', async () => {
    const changeName = vi.fn();
    render(<Form onCustomerChange={changeName}/>);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Escolher endereço salvo' }), { target: { value: 'saved-1' } });
    expect(JSON.parse(screen.getByTestId('delivery-value').textContent ?? '{}')).toEqual({ address, paymentMethod: 'Dinheiro', cashFor: '100', chargeDeliveryFee: true });
    expect(changeName).toHaveBeenCalledWith('Cliente anterior');
    fireEvent.change(screen.getByRole('textbox', { name: 'Rua *' }), { target: { value: 'Rua corrigida' } });
    expect(JSON.parse(screen.getByTestId('delivery-value').textContent ?? '{}').address.street).toBe('Rua corrigida');
  });

  it('descarta uma resposta antiga quando muda para outro WhatsApp', async () => {
    let resolveOld: ((value: { data: typeof rows; error: null }) => void) | undefined;
    rpc.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }));
    const view = render(<Form />);
    await waitFor(() => expect(rpc).toHaveBeenCalledOnce());
    view.rerender(<Form phone=""/>);
    resolveOld?.({ data: rows, error: null });
    await waitFor(() => expect(screen.queryByRole('combobox', { name: 'Escolher endereço salvo' })).not.toBeInTheDocument());
    expect(JSON.parse(screen.getByTestId('delivery-value').textContent ?? '{}').address.street).toBe('');
  });

  it('não consulta endereços sem telefone nem em formulários com busca desativada', async () => {
    render(<DeliveryFields lookup={false} phone="73999990001" value={emptyDelivery()} onChange={vi.fn()}/>);
    await new Promise(resolve => setTimeout(resolve, 650));
    expect(rpc).not.toHaveBeenCalled();
  });
});