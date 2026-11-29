import type { CatalogProduct } from './catalog';

export type BeverageItem = { name: string; qty: number };
export const isSoftDrink = (name: string) => /refrigerante|coca|guaran[aá]|pepsi|sprite|fanta|soda/i.test(name);
export const softDrinkItems = (items: BeverageItem[]) => items.filter(item => item.qty > 0 && isSoftDrink(item.name));
export function checkoutDrinkRecommendations(products: CatalogProduct[]) {
  return products.filter(product => {
    if (!product.available || !isSoftDrink(product.name)) return false;
    const canned = /\blata\b|\b350\s*ml\b/i.test(product.name);
    const oneLiter = /\b1\s*(?:l\b|litros?\b)|\b1000\s*ml\b/i.test(product.name);
    return (canned && product.price === 6) || oneLiter;
  });
}