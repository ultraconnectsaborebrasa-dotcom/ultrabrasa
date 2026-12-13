import { describe, expect, it } from 'vitest';
import { catalogEditorialProducts, catalogScheduleAvailable, catalogSpotlight, type CatalogProduct } from '@/lib/catalog';

const at = (time: string) => new Date(`2026-12-13T${time}:00-03:00`);
const product = (id: string, category: string, image: string | null): CatalogProduct => ({ id, category, image, name: id, price: 19.9, available: true, description: '', illustrative: false, featured: true, sort: 0 });

describe('destaques por horário de Eunápolis', () => {
  it.each(['08:00', '10:30', '13:59'])('destaca marmita às %s', time => expect(catalogSpotlight(at(time))).toBe('lunch'));
  it.each(['07:59', '14:00', '14:59'])('mantém apresentação geral às %s', time => expect(catalogSpotlight(at(time))).toBe('general'));
  it.each(['15:00', '16:00', '23:59'])('destaca hambúrgueres às %s', time => expect(catalogSpotlight(at(time))).toBe('burgers'));
  it('prioriza hambúrgueres mesmo quando outro produto tem foto melhor e não exibe marmitas fora do almoço', () => {
    const items = [product('espetinho', 'Espetinhos', '/api/public/catalog-photo/a'), product('marmita', 'Marmitas', '/api/public/catalog-photo/b'), product('burger', 'Hambúrgueres', null)];
    expect(catalogEditorialProducts(items, at('15:00')).map(item => item.id)).toEqual(['burger', 'espetinho']);
    expect(catalogEditorialProducts(items, at('08:00'))[0]?.id).toBe('marmita');
  });
  it('destaque às 15h não antecipa pedidos de hambúrguer; marmita encerra às 14h', () => {
    expect(catalogScheduleAvailable('Hambúrgueres', null, at('15:00'))).toBe(false);
    expect(catalogScheduleAvailable('Hambúrgueres', null, at('16:00'))).toBe(true);
    expect(catalogScheduleAvailable('Marmitas', null, at('14:00'))).toBe(false);
  });
});