import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogAdmin } from '@/components/pdv/CatalogAdmin';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), upload: vi.fn(), error: vi.fn(), success: vi.fn() }));
vi.mock('sonner', () => ({ toast: { error: mocks.error, success: mocks.success } }));
vi.mock('@/lib/pdv-store', () => ({
  useStore: (select: (state: object) => unknown) => select({ products: [{ id: 'marmita', name: 'Marmita completa', category: 'Marmitas', price: 19.9, active: true, stock: 20, minStock: 5 }] }),
  brl: (n: number) => `R$ ${n}`, setState: vi.fn(), isSaving: () => false, useSaving: () => false,
}));
vi.mock('@/lib/pdv-cloud', () => ({ refreshCloud: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: (table: string) => ({ select: () => table === 'catalog_products'
    ? Promise.resolve({ data: [{ product_id: 'marmita', description: '', image_url: '/original.jpg', published: true, featured: false, sort: 0 }], error: null })
    : { eq: () => ({ maybeSingle: () => Promise.resolve({ data: { config: { dailyOffer: { productId: 'marmita', title: 'Cardápio de hoje', description: 'Churrasco', accompaniments: ['Arroz'], active: true } } }, error: null }) }) } }),
  rpc: mocks.rpc, storage: { from: () => ({ upload: mocks.upload }) },
} }));

describe('editor da Marmita do Dia', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.rpc.mockResolvedValue({ error: null }); mocks.upload.mockResolvedValue({ error: null }); });
  afterEach(cleanup);

  it('troca e salva a foto do mesmo produto, sem alterar preço ou estoque', async () => {
    render(<CatalogAdmin />);
    const input = await screen.findByLabelText('Trocar foto da Marmita do Dia');
    fireEvent.change(input, { target: { files: [new File(['foto'], 'marmita.png', { type: 'image/png' })] } });
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('save_catalog_product', expect.objectContaining({ _product_id: 'marmita', _image_url: expect.stringMatching(/^\/api\/public\/catalog-photo\/marmita-\d+\.png$/) })));
    expect(mocks.upload).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByAltText('Foto da Marmita do Dia')).toHaveAttribute('src', expect.stringContaining('/api/public/catalog-photo/')));
    expect(mocks.rpc).not.toHaveBeenCalledWith('save_catalog_daily_offer', expect.anything());
  });

  it('salva título, carnes e acompanhamentos pelo editor existente', async () => {
    render(<CatalogAdmin />);
    fireEvent.change(await screen.findByLabelText('Título'), { target: { value: 'Cardápio de quinta' } });
    fireEvent.change(screen.getByLabelText('Carnes e descrição do dia'), { target: { value: 'Frango e carne assada' } });
    fireEvent.change(screen.getByLabelText('Acompanhamentos — um por linha'), { target: { value: 'Arroz\nFeijão\nSalada' } });
    fireEvent.click(screen.getByRole('button', { name: /^Salvar oferta do dia$/ }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('save_catalog_daily_offer', { _input: expect.objectContaining({ productId: 'marmita', title: 'Cardápio de quinta', description: 'Frango e carne assada', accompaniments: ['Arroz', 'Feijão', 'Salada'], price: 19.9, stock: 20 }) }));
  });

  it('grava a promoção no preço compartilhado sem chamar o editor de estoque ou foto', async () => {
    mocks.rpc.mockResolvedValue({ data: { price: 17.9, regularPrice: 19.9 }, error: null });
    render(<CatalogAdmin />);
    fireEvent.click(await screen.findByRole('button', { name: 'Promoção de Marmita completa' }));
    fireEvent.change(screen.getByLabelText('Preço promocional de Marmita completa'), { target: { value: '17,90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar promoção' }));
    await waitFor(() => expect(mocks.rpc).toHaveBeenCalledWith('set_catalog_product_promotion', { p_product_id: 'marmita', p_expected_price: 19.9, p_expected_regular: null, p_promotion_price: 17.9 }));
    expect(mocks.rpc).not.toHaveBeenCalledWith('save_catalog_daily_offer', expect.anything());
    expect(mocks.rpc).not.toHaveBeenCalledWith('save_catalog_product', expect.anything());
  });
  it('mantém a foto anterior quando o salvamento falha', async () => {
    mocks.rpc.mockResolvedValue({ error: { message: 'Falha no salvamento' } });
    render(<CatalogAdmin />);
    fireEvent.change(await screen.findByLabelText('Trocar foto da Marmita do Dia'), { target: { files: [new File(['foto'], 'marmita.png', { type: 'image/png' })] } });
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Falha no salvamento'));
    expect(screen.getByAltText('Foto da Marmita do Dia')).toHaveAttribute('src', '/original.jpg');
  });

  it('recusa arquivo que não é foto sem enviar nem salvar', async () => {
    render(<CatalogAdmin />);
    fireEvent.change(await screen.findByLabelText('Trocar foto da Marmita do Dia'), { target: { files: [new File(['texto'], 'arquivo.txt', { type: 'text/plain' })] } });
    expect(mocks.error).toHaveBeenCalledWith('Use foto JPG, PNG ou WEBP');
    expect(mocks.upload).not.toHaveBeenCalled();
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
});