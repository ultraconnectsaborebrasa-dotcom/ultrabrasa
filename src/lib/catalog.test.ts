import { describe, expect, it } from 'vitest';
import { catalogGroupsForDisplay, catalogPreparationMinutes, catalogScheduleAvailable, buildOrderMessage, validateCheckout, dailyOfferState, dailyOfferHasLowStock, type CartLine, type CheckoutForm, type DailyOffer, type CatalogProduct } from './catalog';

const cart: CartLine[] = [{ productId: 'm', name: 'Marmita completa', price: 19.9, qty: 2, note: 'sem salada' }];
const base: CheckoutForm = { customer: 'Ana', phone: '73 99999-0000', type: 'Delivery', address: { street: 'Rua A', number: '10', neighborhood: 'Centro', complement: '', reference: 'Praça', latitude: '-16.37', longitude: '-39.58' }, requestedTime: '', payment: 'Pix', needChange: false, cashFor: '', note: '' };

describe('catalog local schedule', () => {
  const at = (time: string) => new Date(`2026-11-15T${time}:00-03:00`);
  it('marmitas open at 06:00 and close exactly at 15:30 even with legacy 15:00 settings', () => {
    expect(catalogScheduleAvailable('Marmitas', { lunchEnd: '15:00' }, at('05:59'))).toBe(false);
    expect(catalogScheduleAvailable('Marmitas', { lunchEnd: '15:00' }, at('06:00'))).toBe(true);
    expect(catalogScheduleAvailable('Marmitas', { lunchEnd: '15:00' }, at('08:00'))).toBe(true);
    expect(catalogScheduleAvailable('Marmitas', { lunchEnd: '15:00' }, at('15:29'))).toBe(true);
    expect(catalogScheduleAvailable('Marmitas', { lunchEnd: '15:00' }, at('15:30'))).toBe(false);
  });
  it('shows marmitas and their daily highlight only from 06:00 until 15:30', () => {
    const product = (id: string, category: string): CatalogProduct => ({ id, name: id, category, price: 10, available: true, description: '', image: null, illustrative: false, featured: false, sort: 0 });
    const products = [product('marmita', 'Marmitas'), product('bebida', 'Bebidas')];
    const categoriesAt = (time: string) => catalogGroupsForDisplay(products, null, at(time)).map(([category]) => category);
    expect(categoriesAt('05:59')).toEqual(['Bebidas']);
    expect(categoriesAt('06:00')).toEqual(['Marmitas', 'Bebidas']);
    expect(categoriesAt('15:29')).toEqual(['Marmitas', 'Bebidas']);
    expect(categoriesAt('15:30')).toEqual(['Bebidas']);
    expect(catalogScheduleAvailable('Marmitas', null, at('15:30'))).toBe(false);
  });
  it('marmitas open at 06:00 despite a legacy stored 09:00 setting', () => {
    expect(catalogScheduleAvailable('Marmitas', { lunchStart: '09:00', lunchEnd: '15:30' }, at('05:59'))).toBe(false);
    expect(catalogScheduleAvailable('Marmitas', { lunchStart: '09:00', lunchEnd: '15:30' }, at('06:00'))).toBe(true);
  });
  it('hamburgers open exactly at 16:00 before preparation', () => {
    expect(catalogScheduleAvailable('Hambúrgueres', null, at('15:59'))).toBe(false);
    expect(catalogScheduleAvailable('Hambúrgueres', null, at('16:00'))).toBe(true);
  });
  it('merges legacy hamburger category spellings and applies the same schedule', () => {
    const variants = ['Hambúrgueres', 'Hambúrguer', 'Hamburguer', 'HAMBURGUERES'];
    const products: CatalogProduct[] = variants.map((category, index) => ({ id: String(index), name: category, category, price: 10, available: true, description: '', image: null, illustrative: false, featured: false, sort: index }));
    const groups = catalogGroupsForDisplay(products, null, at('18:00'));
    expect(groups.map(([category]) => category)).toEqual(['Hambúrgueres']);
    expect(groups[0][1]).toHaveLength(4);
    variants.forEach(category => {
      expect(catalogScheduleAvailable(category, null, at('15:59'))).toBe(false);
      expect(catalogScheduleAvailable(category, null, at('16:00'))).toBe(true);
      expect(catalogScheduleAvailable(category, null, at('23:30'))).toBe(false);
    });
  });
  it('organizes night combos without changing product categories or duplicating items', () => {
    const names = ['Combo 2 BananaConnect', 'Combo Connectburg+ batata p+ refrigerante lata', 'Combo Promocional 2 Connect + 2 Refrigerante lata ', 'UltraKids', 'BananaConnect', 'DuploConnect'];
    const products: CatalogProduct[] = names.map((name, index) => ({ id: String(index), name, category: 'Hambúrgueres', price: 10, available: true, description: '', image: null, illustrative: false, featured: false, sort: index }));
    const groups = catalogGroupsForDisplay(products, null, at('19:00'));
    expect(groups.map(([category]) => category)).toEqual(['Combos', 'Hambúrgueres']);
    expect(groups[0][1]).toEqual(products.slice(0, 4));
    expect(groups[1][1]).toEqual(products.slice(4));
    expect(groups.flatMap(([, items]) => items).map(p => p.id)).toEqual(products.map(p => p.id));
    expect(products.every(p => p.category === 'Hambúrgueres')).toBe(true);
    expect(catalogScheduleAvailable(groups[0][1][0].category, null, at('15:59'))).toBe(false);
    expect(catalogScheduleAvailable(groups[0][1][0].category, null, at('16:00'))).toBe(true);
    expect(catalogScheduleAvailable(groups[0][1][0].category, null, at('23:30'))).toBe(false);
  });
  it('keeps lunch combos in Marmitas and avoids empty combo sections', () => {
    const product: CatalogProduct = { id: 'm', name: 'Combo de marmitas', category: 'Marmitas', price: 10, available: true, description: '', image: null, illustrative: false, featured: false, sort: 0 };
    expect(catalogGroupsForDisplay([product], null, at('12:00')).map(([category]) => category)).toEqual(['Marmitas']);
    expect(catalogGroupsForDisplay([product], null, at('19:00'))).toEqual([]);
  });
  it('accompaniments open exactly at 16:00', () => {
    expect(catalogScheduleAvailable('Acompanhamentos', null, at('15:59'))).toBe(false);
    expect(catalogScheduleAvailable('Acompanhamentos', null, at('16:00'))).toBe(true);
  });
  it('skewers follow the hamburger schedule from 16:00 with preparation at 18:00', () => {
    expect(catalogScheduleAvailable('Espetinhos', null, at('15:59'))).toBe(false);
    expect(catalogScheduleAvailable('Espetinhos', null, at('16:00'))).toBe(true);
    expect(catalogScheduleAvailable('Espetinhos', null, at('17:30'))).toBe(true);
    expect(catalogPreparationMinutes()).toBe(1080);
  });
  it.each(['Hambúrgueres', 'Espetinhos', 'Acompanhamentos'])('encerra %s às 23:30 mesmo com horário legado', category => {
    expect(catalogScheduleAvailable(category, { nightEnd: '22:10' }, at('22:49'))).toBe(true);
    expect(catalogScheduleAvailable(category, null, at('23:29'))).toBe(true);
    expect(catalogScheduleAvailable(category, null, at('23:30'))).toBe(false);
  });
  it('preparation begins at 18:00 without blocking advance orders', () => {
    expect(catalogPreparationMinutes()).toBe(1080);
    expect(catalogScheduleAvailable('Hambúrgueres', null, at('17:30'))).toBe(true);
  });
});

describe('catalog checkout', () => {
  it('requires coordinates for delivery', () => expect(validateCheckout({ ...base, address: { ...base.address, latitude: '', longitude: '' } }, cart)).toMatch(/Ative a localização/));
  it('rejects invalid coordinates', () => expect(validateCheckout({ ...base, address: { ...base.address, latitude: 'NaN' } }, cart)).toMatch(/Ative a localização/));
  it('allows delivery with captured coordinates', () => expect(validateCheckout(base, cart)).toBeNull());
  it('requires a payment method', () => expect(validateCheckout({ ...base, payment: null }, cart)).toBe('Escolha a forma de pagamento'));
  it('requires street, number and neighborhood for delivery', () => expect(validateCheckout({ ...base, address: { ...base.address, number: '' } }, cart)).toBe('Informe rua, número e bairro'));
  it('pickup does not need an address', () => expect(validateCheckout({ ...base, type: 'Retirada', address: { street: '', number: '', neighborhood: '', complement: '', reference: '' } }, cart)).toBeNull());
  it('change must exceed the total', () => expect(validateCheckout({ ...base, payment: 'Dinheiro', needChange: true, cashFor: '39,80' }, cart)).toMatch(/Troco/));
  it('card on delivery asks for the card machine', () => expect(buildOrderMessage('C1001', { ...base, payment: 'Crédito' }, cart)).toContain('Levar maquininha'));
  it('summary keeps payment pending and includes order code and total', () => {
    const m = buildOrderMessage('C1001', { ...base, payment: 'Dinheiro', needChange: true, cashFor: '50' }, cart);
    expect(m).toContain('Pedido C1001'); expect(m).toContain('Situação do pagamento: pendente'); expect(m).toMatch(/39,80/); expect(m).toMatch(/Troco para R\$\s50,00/);
  });
  it('daily-menu summary identifies the public menu origin and free delivery', () => {
    const m = buildOrderMessage('C1002', base, cart, 'daily-menu');
    expect(m).toContain('Marmita do Dia · Cardápio público');
    expect(m).toMatch(/Taxa de entrega: R\$\s0,00/);
    expect(m).toContain('Situação do pagamento: pendente');
  });
});

describe('daily marmita offer', () => {
  const offer: DailyOffer = {
    productId: 'product-marmita-completa', name: 'Marmita completa', title: 'Cardápio de hoje',
    description: 'Churrasco, carne assada e linguiça de frango', accompaniments: ['Arroz'], active: true,
    price: 19.9, stock: 10, minStock: 5, available: true, image: null,
  };
  it('blocks new orders and reports sold out at zero stock', () => {
    expect(dailyOfferState({ ...offer, stock: 0, available: false }, true)).toBe('sold-out');
  });
  it('shows low stock only with a real limited stock at or below the threshold', () => {
    expect(dailyOfferHasLowStock({ ...offer, stock: 5 })).toBe(true);
    expect(dailyOfferHasLowStock({ ...offer, stock: 6 })).toBe(false);
    expect(dailyOfferHasLowStock({ ...offer, stock: null })).toBe(false);
    expect(dailyOfferHasLowStock({ ...offer, stock: 0 })).toBe(false);
  });
  it('respects offer deactivation, product availability and the lunch schedule', () => {
    expect(dailyOfferState({ ...offer, active: false }, true)).toBe('inactive');
    expect(dailyOfferState({ ...offer, available: false }, true)).toBe('unavailable');
    expect(dailyOfferState(offer, false)).toBe('closed');
    expect(dailyOfferState(offer, true)).toBe('available');
  });
});
