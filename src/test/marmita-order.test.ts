import { describe, expect, it } from 'vitest';
import { initialOrderStatus, isReadyMarmitaOrder } from '@/lib/marmita-order';

const products = [
  { id: 'marmita', category: 'Marmitas', name: 'Marmita completa' },
  { id: 'marmita-2', category: ' marmitas ', name: 'Marmita pequena' },
  { id: 'coca', category: 'Bebidas', name: 'Coca-Cola 350 ml' },
  { id: 'guarana', category: ' Bebidas ', name: 'Guaraná 1 L' },
  { id: 'refri', category: 'Refrigerantes', name: 'Refri 2 L' },
  { id: 'sucos', category: 'Bebidas', name: 'Suco de manga' },
  { id: 'hamburguer', category: 'Hambúrgueres', name: 'Combo com Coca-Cola' },
  { id: 'espeto', category: 'Espetinhos', name: 'Espeto de carne' },
];

const items = (...ids: string[]) => ids.map(productId => ({ productId }));

describe('marmitas prontas sem cozinha', () => {
  it('deixa prontas todas as marmitas, inclusive com observação no item', () => {
    expect(isReadyMarmitaOrder(items('marmita', 'marmita-2'), products)).toBe(true);
    const withNote = [{ productId: 'marmita', note: 'Sem cebola e sem salada' }];
    expect(initialOrderStatus(withNote, products)).toBe('pronto');
  });

  it('deixa pronto o pedido de marmitas com um ou vários refrigerantes', () => {
    expect(initialOrderStatus(items('marmita', 'coca'), products)).toBe('pronto');
    expect(initialOrderStatus(items('marmita', 'marmita-2', 'coca', 'guarana', 'refri'), products)).toBe('pronto');
    const withNote = [{ productId: 'marmita', note: 'Sem macarrão' }, ...items('coca')];
    expect(initialOrderStatus(withNote, products)).toBe('pronto');
  });

  it('não libera pedidos com produtos que exigem preparo, inclusive combos com refrigerante no nome', () => {
    for (const other of ['hamburguer', 'espeto', 'sucos']) {
      expect(initialOrderStatus(items('marmita', 'coca', other), products)).toBe('cozinha');
    }
  });

  it('não libera carrinhos sem marmita, vazios ou com produto desconhecido', () => {
    for (const cart of [[], items('coca'), items('coca', 'guarana'), items('desconhecido'), items('marmita', 'desconhecido')]) {
      expect(initialOrderStatus(cart, products)).toBe('cozinha');
    }
  });
});
