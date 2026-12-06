import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogCheckout } from '@/components/catalog/CatalogCheckout';
import { dailyOfferState, type CartLine, type DailyOffer } from '@/lib/catalog';

vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: vi.fn() } }));

const offer: DailyOffer = {
  productId: 'product-marmita-completa', name: 'Marmita completa', title: 'Cardápio de hoje',
  description: 'Marmita do dia', accompaniments: ['Arroz'], active: true, price: 19.9,
  stock: 10, minStock: 5, available: true, image: null,
};
const cart: CartLine[] = [{ productId: offer.productId, name: offer.name, price: offer.price, qty: 1, note: '' }];

describe('estoque esgotado no cardápio público', () => {
  afterEach(() => localStorage.removeItem('ub-catalog-last-order'));

  it('deixa a oferta indisponível mesmo com estoque e horário válidos', () => {
    expect(dailyOfferState(offer, true, true)).toBe('unavailable');
    expect(dailyOfferState(offer, true, false)).toBe('available');
  });

  it('não permite finalizar o carrinho enquanto o bloqueio estiver ativo', () => {
    render(<CatalogCheckout cart={cart} setCart={vi.fn()} open setOpen={vi.fn()} orderingDisabled />);
    expect(screen.getByRole('alert')).toHaveTextContent('Cardápio indisponível no momento');
    expect(screen.getByRole('button', { name: 'Indisponível no momento' })).toBeDisabled();
  });

  it('mantém o C1299 acessível quando novos pedidos estão bloqueados', async () => {
    localStorage.setItem('ub-catalog-last-order', JSON.stringify({
      code: 'C1299', link: 'https://wa.me/5573982423404', createdAt: Date.now(),
    }));
    render(<CatalogCheckout cart={[]} setCart={vi.fn()} open={false} setOpen={vi.fn()} orderingDisabled />);
    expect(await screen.findByRole('button', { name: /Pedido C1299 registrado · ver detalhes/ })).toBeVisible();
  });

  it('volta a permitir finalizar quando o bloqueio é encerrado', () => {
    render(<CatalogCheckout cart={cart} setCart={vi.fn()} open setOpen={vi.fn()} />);
    expect(screen.getByRole('button', { name: /Finalizar pedido/ })).toBeEnabled();
  });
});
