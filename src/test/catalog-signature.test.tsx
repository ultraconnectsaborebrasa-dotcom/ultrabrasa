import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import type { CatalogProduct, PublicCatalog } from '@/lib/catalog';

const mock = vi.hoisted(() => ({ data: null as PublicCatalog | null, rpc: vi.fn() }));
vi.mock('@tanstack/react-query', () => ({ useSuspenseQuery: () => ({ data: mock.data }) }));
vi.mock('@tanstack/react-router', () => ({
  createFileRoute: () => (options: unknown) => options,
  Link: ({ to, children, className }: { to: string; children: ReactNode; className?: string }) => <a href={to} className={className}>{children}</a>,
}));
vi.mock('@/lib/public-catalog-query', () => ({ publicCatalogQuery: {} }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: mock.rpc } }));
import { CardapioPage } from '@/routes/cardapio';
import { DailyMenuPage } from '@/routes/marmita-do-dia';

const product = (id: string, name: string, category: string, price: number, featured = false): CatalogProduct => ({
  id, name, category, price, available: true, description: 'Preparado com carinho', image: '/example.jpg', illustrative: false, featured, sort: 0,
});
const marmita = product('m', 'Marmita completa', 'Marmitas', 19.90);
const burger = product('b', 'BananaConnect', 'Hambúrgueres', 37.97, true);
const drink = product('d', 'Coca-Cola 350 ml', 'Bebidas', 6);
const fixture = (paused = false): PublicCatalog => ({
  stockExhausted: paused, settings: { freeDeliveryEunapolis: true, deliveryStart: '11:00' },
  products: [marmita, burger, drink],
  dailyOffer: { productId: marmita.id, name: marmita.name, title: 'Cardápio de hoje', description: 'Churrasco e acompanhamentos', accompaniments: ['Arroz', 'Farofa de feijão'], active: true, image: marmita.image, price: marmita.price, stock: 20, minStock: 5, available: true },
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-03T15:00:00Z'));
  mock.data = fixture(); mock.rpc.mockReset();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: { getCurrentPosition: vi.fn((success: PositionCallback) => success({ coords: { latitude: -16.37, longitude: -39.58, accuracy: 18 } } as GeolocationPosition)) } });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.useRealTimers(); });
describe('cardápio Signature — experiência de compra', () => {
  it('mantém a ação principal de compra, endereço manual e GPS sem registrar pedido ao abrir o carrinho', () => {
    render(<CardapioPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Comprar agora: Marmita completa' }));
    const dialog = screen.getByRole('dialog', { name: 'Carrinho' });
    expect(within(dialog).getByText('Marmita completa')).toBeVisible();
    expect(within(dialog).getByPlaceholderText('Rua')).toBeVisible();
    expect(within(dialog).getByPlaceholderText('Número')).toBeVisible();
    expect(within(dialog).getByText('Precisão estimada: cerca de 18 m.')).toBeVisible();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it('permite adicionar produtos, ver o total e abrir o carrinho pelo botão fixo', () => {
    vi.setSystemTime(new Date('2027-01-03T22:00:00Z'));
    render(<CardapioPage />);
    const section = screen.getByRole('region', { name: 'Hambúrgueres', exact: true });
    fireEvent.click(within(section).getByRole('button', { name: 'Adicionar BananaConnect' }));
    const fixed = screen.getByRole('button', { name: /Finalizar pedido.*1 item/ });
    expect(fixed).toHaveTextContent(/37,97/);
    fireEvent.click(fixed);
    expect(screen.getByRole('dialog', { name: 'Carrinho' })).toBeVisible();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it('mantém busca e descrições sem exibir uma ação de compra durante a pausa', () => {
    mock.data = fixture(true);
    render(<CardapioPage />);
    expect(screen.getByText(/Cardápio indisponível no momento/)).toBeVisible();
    expect(screen.queryByRole('button', { name: /Adicionar BananaConnect/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('img', { name: 'BananaConnect' })[0]?.closest('article')).not.toHaveClass('opacity-60');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar no cardápio' }), { target: { value: 'banana' } });
    expect(screen.getByText(/1 opção encontrada/)).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Marmitas', exact: true })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ver detalhes de BananaConnect' }));
    expect(screen.getByRole('dialog', { name: 'BananaConnect' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Pedidos pausados' })).toBeDisabled();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
  it('preserva a compra direta e os acompanhamentos na página da marmita do dia', () => {
    render(<DailyMenuPage />);
    expect(screen.getByRole('heading', { name: 'Marmita do dia' })).toBeVisible();
    expect(screen.getByText('Farofa de feijão')).toBeVisible();
    fireEvent.click(screen.getAllByRole('button', { name: /Comprar agora/ })[0]!);
    expect(screen.getByRole('dialog', { name: 'Carrinho' })).toBeVisible();
    expect(mock.rpc).not.toHaveBeenCalled();
  });
});
