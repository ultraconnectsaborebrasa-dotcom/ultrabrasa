import { describe, expect, it } from 'vitest';
import { SABBATH_STOCK_EXHAUSTED_MESSAGE, STOCK_EXHAUSTED_MESSAGE, stockExhaustedMessage } from '@/lib/whatsapp-stock-exhausted';

describe('Aviso de estoque esgotado por dia em Eunápolis', () => {
  it.each(['2026-12-18', '2026-12-19'])('usa o aviso especial na sexta e sábado: %s', day => {
    expect(stockExhaustedMessage(new Date(`${day}T10:31:00-03:00`), 'Aviso personalizado')).toBe(SABBATH_STOCK_EXHAUSTED_MESSAGE);
  });
  it.each(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'])('preserva o aviso nos outros dias: %s', day => {
    const now = new Date(`${day}T10:31:00-03:00`);
    expect(stockExhaustedMessage(now)).toBe(STOCK_EXHAUSTED_MESSAGE);
    expect(stockExhaustedMessage(now, 'Aviso personalizado')).toBe('Aviso personalizado');
  });
  it.each([
    ['2026-12-18T02:59:59Z', STOCK_EXHAUSTED_MESSAGE],
    ['2026-12-18T03:00:00Z', SABBATH_STOCK_EXHAUSTED_MESSAGE],
    ['2026-12-20T02:59:59Z', STOCK_EXHAUSTED_MESSAGE],
    ['2026-12-20T03:00:00Z', STOCK_EXHAUSTED_MESSAGE],
  ])('respeita a virada local do dia: %s', (instant, expected) => {
    expect(stockExhaustedMessage(new Date(instant))).toBe(expected);
  });
  it('mantém o descanso até antes do expediente noturno de sábado', () => {
    expect(stockExhaustedMessage(new Date('2026-12-19T15:59:59-03:00'))).toBe(SABBATH_STOCK_EXHAUSTED_MESSAGE);
  });
  it.each(['16:00:00', '18:00:00', '22:15:00', '23:59:59'])('usa o encerramento normal no sábado às %s', time => {
    const now = new Date(`2026-12-19T${time}-03:00`);
    expect(stockExhaustedMessage(now)).toBe(STOCK_EXHAUSTED_MESSAGE);
    expect(stockExhaustedMessage(now, 'Aviso personalizado')).toBe('Aviso personalizado');
  });
});