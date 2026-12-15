import { describe, expect, it } from 'vitest';
import { settlementAmount, teamEntrySignedAmount, teamEntryStatus } from '@/lib/team-settlement';
describe('acertos manuais da equipe', () => {
  it('mostra consumo de R$ 39,80 como saldo negativo e crédito como positivo', () => {
    expect(teamEntrySignedAmount('consumption', 39.8)).toBe(-39.8);
    expect(teamEntrySignedAmount('debt', 10)).toBe(-10);
    expect(teamEntrySignedAmount('credit', 60)).toBe(60);
  });
  it('aceita valor em reais e rejeita negativos ou frações de centavo', () => {
    expect(settlementAmount('19,90')).toBe(19.9);
    expect(settlementAmount('0')).toBe(0);
    expect(settlementAmount('-6')).toBeNull();
    expect(settlementAmount('6.999')).toBeNull();
    expect(settlementAmount('')).toBeNull();
  });
  it('diferencia quitação parcial e total de um consumo', () => {
    const row = { cancelled: false, open_shift: false, amount: 25.9, settled_amount: 0 };
    expect(teamEntryStatus(row)).toBe('Pendente');
    expect(teamEntryStatus({ ...row, settled_amount: 6 })).toBe('Parcial');
    expect(teamEntryStatus({ ...row, settled_amount: 25.9 })).toBe('Quitado');
  });
  it('turno aberto nunca aparece como quitado', () => {
    expect(teamEntryStatus({ cancelled: false, open_shift: true, amount: 60, settled_amount: 0 })).toBe('Turno aberto');
  });
});