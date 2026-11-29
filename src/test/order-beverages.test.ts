import { describe, expect, it } from 'vitest';
import { cannedDrinkRecommendations, softDrinkItems } from '@/lib/order-beverages';
import { courierPushMessage } from '@/lib/courier-push';
import type { CatalogProduct } from '@/lib/catalog';

const product = (patch: Partial<CatalogProduct>): CatalogProduct => ({ id: 'coca-lata', name: 'Coca-Cola 350 ml', category: 'Bebidas', price: 6, available: true, description: '', image: null, illustrative: false, featured: false, sort: 0, ...patch });
describe('refrigerantes na comanda', () => {
  it('recomenda lata a R$ 6 somente quando disponível no PDV', () => {
    expect(cannedDrinkRecommendations([product({}), product({ id: 'esgotado', available: false }), product({ id: 'litro', name: 'Coca-Cola 1 L', price: 12 }), product({ id: 'outro-preco', price: 7 })]).map(item => item.id)).toEqual(['coca-lata']);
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