import { describe, expect, it } from 'vitest';
import { deliveryOrderTime } from '@/lib/delivery-order-time';

describe('tempo desde a criação do pedido', () => {
  const now = Date.parse('2026-12-20T15:08:00Z');
  it('usa o horário da Bahia e conta horas e minutos desde o pedido', () => {
    expect(deliveryOrderTime('2026-12-20T13:40:00Z', now)).toEqual({ clock: '10:40', elapsed: '1h 28min' });
  });
  it('conta desde o dia anterior sem reiniciar à meia-noite', () => {
    expect(deliveryOrderTime('2026-12-19T15:08:00Z', now)?.elapsed).toBe('24h 0min');
  });
  it('mostra menos de um minuto para pedidos novos e evita duração negativa', () => {
    expect(deliveryOrderTime('2026-12-20T15:07:40Z', now)?.elapsed).toBe('menos de 1 min');
    expect(deliveryOrderTime('2026-12-20T15:09:00Z', now)?.elapsed).toBe('menos de 1 min');
  });
  it('não inventa horário quando a data está ausente ou inválida', () => {
    expect(deliveryOrderTime('', now)).toBeNull();
    expect(deliveryOrderTime('inválida', now)).toBeNull();
  });
});