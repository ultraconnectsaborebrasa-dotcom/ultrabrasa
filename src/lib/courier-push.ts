import { softDrinkItems, type BeverageItem } from './order-beverages';

export function courierPushMessage(token: string, eventId: string, items: BeverageItem[] = [], updated = false) {
  const drinks = softDrinkItems(items);
  const body = drinks.length ? `Leve o refrigerante: ${drinks.map(item => `${item.qty}× ${item.name}`).join(', ')}. Confira o pedido no aplicativo.` : 'Abra o aplicativo para conferir o pedido e iniciar sua rota.';
  return { message: { token, data: { title: updated ? 'Pedido atualizado · confira a bebida' : drinks.length ? 'Nova entrega · tem refrigerante' : 'Nova entrega para você', body, eventId, path: '/' }, android: { priority: 'HIGH', ttl: '900s' } } };
}

export function courierInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map(part => Array.from(part)[0] ?? '').join('').toLocaleUpperCase('pt-BR') || '?';
}