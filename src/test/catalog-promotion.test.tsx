import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CatalogPromotionEditor } from '@/components/pdv/CatalogPromotionEditor';
import { CatalogPrice } from '@/components/catalog/CatalogPrice';
import { activePromotionReference, parsePromotionPrice, promotionReference } from '@/lib/catalog-promotion';
import { confirmedCatalogCart, reconcileCatalogCart } from '@/lib/catalog';

afterEach(cleanup);
describe('preço promocional', () => {
  it('aceita valor positivo menor que o original, com centavos, sem inventar desconto', () => {
    expect(parsePromotionPrice('49,97', 67.90)).toBe(49.97);
    for (const invalid of ['', '0', '-1', '67,90', '100', '3,141', 'NaN', '1e1']) expect(parsePromotionPrice(invalid, 67.90)).toBeNull();
    expect(activePromotionReference(49.97,67.90,49.97)).toBe(67.90);
    expect(activePromotionReference(59.90,67.90,49.97)).toBeNull();
    expect(promotionReference(20,19)).toBeNull();
  });
  it('mostra preço original riscado e valor real com destaque apenas quando a oferta é válida', () => {
    const {rerender}=render(<CatalogPrice price={49.97} regularPrice={67.90}/>);
    expect(screen.getByText('PROMOÇÃO')).toBeVisible();
    expect(screen.getByText(/67,90/).tagName).toBe('S');
    expect(screen.getByText(/49,97/)).toBeVisible();
    rerender(<CatalogPrice price={67.90} regularPrice={67.90}/>);
    expect(screen.queryByText('PROMOÇÃO')).not.toBeInTheDocument();
  });
  it('exige preço menor e permite encerrar uma promoção sem digitar novamente o preço original', async () => {
    const save=vi.fn().mockResolvedValue(true);
    const {rerender}=render(<CatalogPromotionEditor name="Hambúrguer" price={67.90} regularPrice={null} busy={false} onSave={save}/>);
    fireEvent.click(screen.getByRole('button',{name:'Promoção de Hambúrguer'}));
    const field=screen.getByLabelText('Preço promocional de Hambúrguer');
    fireEvent.change(field,{target:{value:'70'}});
    expect(screen.getByRole('button',{name:'Salvar promoção'})).toBeDisabled();
    fireEvent.change(field,{target:{value:'49,97'}});
    fireEvent.click(screen.getByRole('button',{name:'Salvar promoção'}));
    await waitFor(()=>expect(save).toHaveBeenCalledWith(49.97));
    await waitFor(()=>expect(screen.queryByLabelText('Preço promocional de Hambúrguer')).not.toBeInTheDocument());
    rerender(<CatalogPromotionEditor name="Hambúrguer" price={49.97} regularPrice={67.90} busy={false} onSave={save}/>);
    fireEvent.click(screen.getByRole('button',{name:'Promoção de Hambúrguer'}));
    fireEvent.click(screen.getByRole('button',{name:'Encerrar promoção'}));
    await waitFor(()=>expect(save).toHaveBeenCalledWith(null));
  });
  it('atualiza carrinho em andamento e respeita o preço retornado pelo servidor', () => {
    const cart=[{productId:'p',name:'Hambúrguer',price:67.9,qty:2,note:'sem cebola'}];
    const next=reconcileCatalogCart(cart,[{id:'p',name:'Hambúrguer',price:49.97}]);
    expect(next[0]).toEqual({...cart[0],price:49.97});
    expect(reconcileCatalogCart(next,[{id:'p',name:'Hambúrguer',price:49.97}])).toBe(next);
    expect(confirmedCatalogCart(cart,[{name:'Hambúrguer',price:49.97,qty:2,note:'sem cebola'}])).toEqual(next);
    expect(confirmedCatalogCart(cart,[])).toBeNull();
  });
});
