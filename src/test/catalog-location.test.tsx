import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { validateCheckout, buildOrderMessage, type CheckoutForm } from '@/lib/catalog';
import { deliveryCoordinates, emptyAddress, googleMapsLink } from '@/lib/delivery';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
const cart = [{ productId: 'm', name: 'Marmita', price: 19.9, qty: 1, note: '' }];
function setup() { render(<CatalogCheckout cart={cart} setCart={vi.fn()} open setOpen={vi.fn()} />); }
afterEach(() => { localStorage.clear(); rpc.mockReset(); vi.restoreAllMocks(); });
describe('localização da entrega no cardápio', () => {
  it('aceita endereço completo sem GPS somente quando o cliente marca que não está no local', () => {
    const form: CheckoutForm = { customer: 'Cliente', phone: '73999999999', type: 'Delivery', address: { street: 'Rua A', number: '18', neighborhood: 'Centro', complement: '', reference: '', notAtLocation: true }, requestedTime: '', payment: 'Pix', needChange: false, cashFor: '', note: '' };
    expect(validateCheckout(form, cart)).toBeNull();
    expect(buildOrderMessage('C1', form, cart)).toContain('Endereço digitado, sem GPS');
    expect(validateCheckout({ ...form, address: { ...form.address, number: '' } }, cart)).toBe('Informe rua, número e bairro');
    expect(validateCheckout({ ...form, address: { ...form.address, notAtLocation: false } }, cart)).toBe('Ative a localização para enviar seu pedido de entrega');
  });
  it('envia pedido fora do local sem coordenadas mesmo após capturar GPS', async () => {
    const get = vi.fn((success: PositionCallback) => success({ coords: { latitude: -16.37, longitude: -39.58 } } as GeolocationPosition));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Resposta simulada' } });
    setup();
    await screen.findByText('Localização capturada. Confira também rua, número e bairro.');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Não estou no local da entrega' }));
    for (const [placeholder, value] of [['Nome', 'Cliente'], ['WhatsApp com DDD', '73999999999'], ['Rua', 'Rua A'], ['Número', '18'], ['Bairro (Eunápolis)', 'Centro']]) {
      fireEvent.change(screen.getByPlaceholderText(placeholder!), { target: { value } });
    }
    fireEvent.click(screen.getByRole('button', { name: /^Pix$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Finalizar pedido/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('catalog_place_order', expect.objectContaining({ _order: expect.objectContaining({ address: expect.objectContaining({ notAtLocation: true, latitude: '', longitude: '', street: 'Rua A', number: '18', neighborhood: 'Centro' }) }) })));
  });
  it('descarta uma captura em andamento ao marcar que não está no local e solicita novamente ao desmarcar', async () => {
    let callback: PositionCallback | undefined;
    const get = vi.fn((success: PositionCallback) => { callback = success; });
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    setup();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Não estou no local da entrega' }));
    callback?.({ coords: { latitude: -16, longitude: -39 } } as GeolocationPosition);
    expect(screen.getByRole('status')).toHaveTextContent('somente o endereço digitado');
    expect(screen.queryByText('Localização capturada. Confira também rua, número e bairro.')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Finalizar pedido/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Não estou no local da entrega' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('não solicita localização com o carrinho fechado ou vazio', () => {
    const get = vi.fn();
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    const { rerender } = render(<CatalogCheckout cart={cart} setCart={vi.fn()} open={false} setOpen={vi.fn()} />);
    expect(get).not.toHaveBeenCalled();
    rerender(<CatalogCheckout cart={[]} setCart={vi.fn()} open setOpen={vi.fn()} />);
    expect(get).not.toHaveBeenCalled();
  });
  it('captura coordenadas somente após autorização e pede GPS atual de alta precisão', async () => {
    const get = vi.fn((success: PositionCallback) => success({ coords: { latitude: -16.37, longitude: -39.58 } } as GeolocationPosition));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    setup();
    expect(await screen.findByRole('status')).toHaveTextContent('Localização capturada');
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
  it('explica permissão negada sem inventar coordenadas', async () => {
    const get = vi.fn((_success: PositionCallback, fail: PositionErrorCallback) => fail({ code: 1 } as GeolocationPositionError));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    setup();
    expect(await screen.findByRole('alert')).toHaveTextContent('Permita a localização');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
  it('não reutiliza coordenadas antigas nem exige GPS na retirada', async () => {
    localStorage.setItem('ub-catalog-customer', JSON.stringify({ address: { latitude: '-16', longitude: '-39' } }));
    const get = vi.fn();
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    localStorage.setItem('ub-catalog-customer', JSON.stringify({ type: 'Retirada', address: { latitude: '-16', longitude: '-39' } }));
    setup();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Retirada' })).toBeVisible());
    expect(get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Entrega' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Localização capturada. Confira também rua, número e bairro.')).not.toBeInTheDocument();
  });
  it('preserva o endereço manual e envia somente o melhor ponto GPS para o mapa do entregador', async () => {
    const position = (latitude: number, longitude: number, accuracy: number) => ({ coords: { latitude, longitude, accuracy } } as GeolocationPosition);
    const get = vi.fn((success: PositionCallback) => success(position(-16.37, -39.58, 100)));
    let update: PositionCallback | undefined;
    const watch = vi.fn((success: PositionCallback) => { update = success; return 17; });
    const clear = vi.fn();
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get, watchPosition: watch, clearWatch: clear } });
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Resposta simulada' } });
    setup();
    await screen.findByText('Precisão estimada: cerca de 100 m.');
    expect(screen.getByText(/Melhorando a precisão/)).toBeVisible();
    expect(watch).toHaveBeenCalledTimes(1);
    for (const [placeholder, value] of [['Nome', 'Cliente'], ['WhatsApp com DDD', '73999999999'], ['Rua', 'Rua Teste'], ['Número', '18'], ['Bairro (Eunápolis)', 'Centro'], ['Ponto de referência (opcional)', 'Portão azul']]) {
      fireEvent.change(screen.getByPlaceholderText(placeholder!), { target: { value } });
    }
    act(() => update?.(position(-16.38, -39.59, 60)));
    expect(screen.getByText('Precisão estimada: cerca de 60 m.')).toBeVisible();
    act(() => update?.(position(-16.39, -39.6, 90)));
    expect(screen.getByText('Precisão estimada: cerca de 60 m.')).toBeVisible();
    act(() => update?.(position(-16.3812, -39.5912, 12)));
    expect(screen.getByText('Precisão estimada: cerca de 12 m.')).toBeVisible();
    expect(clear).toHaveBeenCalledWith(17);
    act(() => update?.(position(-16.4, -39.6, 4)));
    expect(screen.getByText('Precisão estimada: cerca de 12 m.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^Pix$/ }));
    fireEvent.click(screen.getByRole('button', { name: /Finalizar pedido/ }));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    const address = rpc.mock.calls[0]![1]._order.address;
    expect(address).toMatchObject({ street: 'Rua Teste', number: '18', neighborhood: 'Centro', reference: 'Portão azul', latitude: '-16.3812', longitude: '-39.5912' });
    const deliveryAddress = { ...emptyAddress(), ...address };
    expect(deliveryCoordinates({ address: deliveryAddress })).toEqual({ latitude: -16.3812, longitude: -39.5912 });
    expect(googleMapsLink(deliveryAddress)).toContain('destination=-16.3812%2C-39.5912');
  });

  it('interrompe o refinamento ao fechar o carrinho e solicita GPS novo ao reabrir', async () => {
    let update: PositionCallback | undefined;
    const get = vi.fn((success: PositionCallback) => success({ coords: { latitude: -16.37, longitude: -39.58, accuracy: 100 } } as GeolocationPosition));
    const watch = vi.fn((success: PositionCallback) => { update = success; return 18; });
    const clear = vi.fn();
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get, watchPosition: watch, clearWatch: clear } });
    const props = { cart, setCart: vi.fn(), setOpen: vi.fn() };
    const { rerender } = render(<CatalogCheckout {...props} open />);
    await screen.findByText('Precisão estimada: cerca de 100 m.');
    const stale = update;
    rerender(<CatalogCheckout {...props} open={false} />);
    expect(clear).toHaveBeenCalledWith(18);
    act(() => stale?.({ coords: { latitude: -16.5, longitude: -39.6, accuracy: 5 } } as GeolocationPosition));
    rerender(<CatalogCheckout {...props} open />);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Precisão estimada: cerca de 100 m.')).toBeVisible();
  });

  it('não inicia refinamento quando o GPS já tem boa precisão', async () => {
    const get = vi.fn((success: PositionCallback) => success({ coords: { latitude: -16.37, longitude: -39.58, accuracy: 19 } } as GeolocationPosition));
    const watch = vi.fn();
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get, watchPosition: watch, clearWatch: vi.fn() } });
    setup();
    await screen.findByText('Precisão estimada: cerca de 19 m.');
    expect(watch).not.toHaveBeenCalled();
  });
});
