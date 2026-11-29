import type { CatalogProduct } from './catalog';

export type BeverageItem = { name: string; qty: number };
export const isSoftDrink = (name: string) => /refrigerante|coca|guaran[aá]|pepsi|sprite|fanta|soda/i.test(name);
export const softDrinkItems = (items: BeverageItem[]) => items.filter(item => item.qty > 0 && isSoftDrink(item.name));
export function cannedDrinkRecommendations(products: CatalogProduct[]) {
  return products.filter(product => product.available && product.price === 6 && isSoftDrink(product.name) && /lata|350\s*ml/i.test(product.name));
}