import { describe, expect, it } from 'vitest';
import { directSaleQuantity, directSaleTotal } from '@/lib/courier-direct-sale';

describe('venda direta do entregador', () => {
  it('nunca vende mais do que as marmitas livres', () => {
    expect(directSaleQuantity(5, 3)).toBe(3);
    expect(directSaleQuantity(2, 3)).toBe(2);
    expect(directSaleQuantity(0, 3)).toBe(1);
  });
  it('não vende sem marmita livre ou sem carga', () => {
    expect(directSaleQuantity(1, 0)).toBe(0);
    expect(directSaleQuantity(1, null)).toBe(0);
    expect(directSaleQuantity(1, -2)).toBe(0);
  });
  it('calcula o total pelo preço do PDV', () => {
    expect(directSaleTotal(19.9, 2)).toBe(39.8);
    expect(directSaleTotal(null, 2)).toBe(0);
  });
});
