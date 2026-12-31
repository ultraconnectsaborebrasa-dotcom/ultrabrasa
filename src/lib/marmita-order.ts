import { isSoftDrink } from './order-beverages';

export type MarmitaOrderProduct = { id: string; category: string; name: string };
export type MarmitaOrderItem = { productId: string };

const categoryOf = (product: MarmitaOrderProduct) => product.category.trim().toLocaleLowerCase('pt-BR');
const isMarmita = (product: MarmitaOrderProduct) => categoryOf(product) === 'marmitas';
const isReadySoftDrink = (product: MarmitaOrderProduct) => {
  const category = categoryOf(product);
  return category === 'refrigerantes' || category === 'refrigerante' ||
    (category === 'bebidas' && isSoftDrink(product.name));
};

/** Requires at least one marmita; only marmitas and refrigerantes may skip preparation.
 * Notes, including preparation instructions, do not affect this operational status. */
export function isReadyMarmitaOrder(items: MarmitaOrderItem[], products: MarmitaOrderProduct[]): boolean {
  if (!items.length) return false;
  const selected = items.map(item => products.find(product => product.id === item.productId));
  return selected.some(product => product && isMarmita(product)) &&
    selected.every(product => !!product && (isMarmita(product) || isReadySoftDrink(product)));
}

export function initialOrderStatus(items: MarmitaOrderItem[], products: MarmitaOrderProduct[]): 'cozinha' | 'pronto' {
  return isReadyMarmitaOrder(items, products) ? 'pronto' : 'cozinha';
}
