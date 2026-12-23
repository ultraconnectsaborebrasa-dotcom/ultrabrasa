import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));
const cart = [{ productId: 'm', name: 'Marmita', price: 19.9, qty: 1, note: '' }];
function setup() { render(<CatalogCheckout cart={cart} setCart={vi.fn()} open setOpen={vi.fn()} />); }
afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
describe('localização da entrega no cardápio', () => {
  it('captura coordenadas somente após autorização e pede GPS atual de alta precisão', async () => {
    const get = vi.fn((success: PositionCallback) => success({ coords: { latitude: -16.37, longitude: -39.58 } } as GeolocationPosition));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    setup();
    expect(get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Ativar localização da entrega' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Localização capturada');
    expect(get).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
  });
  it('explica permissão negada sem inventar coordenadas', async () => {
    const get = vi.fn((_success: PositionCallback, fail: PositionErrorCallback) => fail({ code: 1 } as GeolocationPositionError));
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: get } });
    setup(); fireEvent.click(screen.getByRole('button', { name: 'Ativar localização da entrega' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Permita a localização');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
  it('não reutiliza coordenadas antigas nem exige GPS na retirada', async () => {
    localStorage.setItem('ub-catalog-customer', JSON.stringify({ address: { latitude: '-16', longitude: '-39' } }));
    setup();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ativar localização da entrega' })).toBeVisible());
    fireEvent.click(screen.getByRole('button', { name: 'Retirada' }));
    expect(screen.queryByRole('button', { name: 'Ativar localização da entrega' })).not.toBeInTheDocument();
  });
});
