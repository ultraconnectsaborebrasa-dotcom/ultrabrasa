import { describe, expect, it } from 'vitest';
import { canCorrectDeliveryMapPin, emptyAddress, googleMapsLink, type DeliveryStatus } from '@/lib/delivery';

const eligible = (status: DeliveryStatus) => canCorrectDeliveryMapPin({ status });

describe('correção manual do ponto da entrega', () => {
  it('usa as coordenadas corrigidas para navegar até o cliente', () => {
    const address = { ...emptyAddress(), street: 'Rua A', number: '10', latitude: '-16.37', longitude: '-39.58' };
    const original = googleMapsLink(address);
    const updated = googleMapsLink({ ...address, latitude: '-16.38', longitude: '-39.59' });
    expect(new URL(updated).searchParams.get('destination')).toBe('-16.38,-39.59');
    expect(updated).not.toBe(original);
  });
  it('mantém a correção disponível depois que a entrega pronta é designada', () => {
    expect(eligible('Pronto para entrega')).toBe(true);
  });

  it('permite corrigir o ponto depois que o motoboy saiu para entrega', () => {
    expect(eligible('Em rota')).toBe(true);
  });

  it('não permite alterar entregas concluídas, canceladas ou ainda em preparo', () => {
    expect(eligible('Entregue')).toBe(false);
    expect(eligible('Cancelado')).toBe(false);
    expect(eligible('Aguardando preparo')).toBe(false);
  });
});
