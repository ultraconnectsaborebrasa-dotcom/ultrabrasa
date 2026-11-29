import { describe, expect, it } from 'vitest';
import { checkoutDrinkRecommendations, softDrinkItems } from '@/lib/order-beverages';
import { courierPushMessage } from '@/lib/courier-push';
import type { CatalogProduct } from '@/lib/catalog';

const product = (patch: Partial<CatalogProduct>): CatalogProduct => ({ id: 'coca-lata', name: 'Coca-Cola 350 ml', category: 'Bebidas', price: 6, available: true, description: '', image: null, illustrative: false, featured: false, sort: 0, ...patch });
describe('refrigerantes na comanda', () => {
  it('recomenda lata a R$ 6 somente quando disponível no PDV', () => {
    expect(checkoutDrinkRecommendations([product({}), product({ id: 'esgotado', available: false }), product({ id: 'outro-preco', price: 7 })]).map(item => item.id)).toEqual(['coca-lata']);
  });
  it('inclui refrigerantes de 1 litro com o preço real sem oferecer outros tamanhos', () => {
    const recommendations = checkoutDrinkRecommendations([
      product({ id: 'litro', name: 'Coca-Cola 1 L', price: 12 }),
      product({ id: 'por-extenso', name: 'Guaraná 1 litro', price: 10 }),
      product({ id: 'mil-ml', name: 'Pepsi 1000 ml', price: 11 }),
      product({ id: 'esgotado-litro', name: 'Coca-Cola 1 L', available: false }),
      product({ id: 'dois-litros', name: 'Coca-Cola 2 L' }),
      product({ id: 'um-e-meio', name: 'Coca-Cola 1,5 L' }),
      product({ id: 'agua', name: 'Água 1 L' }),
    ]);
    expect(recommendations.map(item => ({ id: item.id, price: item.price }))).toEqual([
      { id: 'litro', price: 12 }, { id: 'por-extenso', price: 10 }, { id: 'mil-ml', price: 11 },
    ]);
  });
  it('identifica refrigerante e combo sem confundir a marmita', () => {
    expect(softDrinkItems([{ name: 'Marmita completa', qty: 2 }, { name: 'Guaraná 350 ml', qty: 2 }, { name: 'Combo + refrigerante lata', qty: 1 }])).toEqual([{ name: 'Guaraná 350 ml', qty: 2 }, { name: 'Combo + refrigerante lata', qty: 1 }]);
  });
  it('leva refrigerante e quantidade no aviso individual de designação', () => {
    const message = courierPushMessage('aparelho', 'evento', [{ name: 'Coca-Cola 350 ml', qty: 2 }]);
    expect(message.message.data.body).toContain('2× Coca-Cola 350 ml');
    expect(message.message.token).toBe('aparelho');
  });
  it('diferencia adição de bebida na mesma entrega do aviso de nova entrega', () => {
    expect(courierPushMessage('aparelho', 'edicao', [{ name: 'Pepsi Lata', qty: 1 }], true).message.data.title).toBe('Pedido atualizado · confira a bebida');
  });
});