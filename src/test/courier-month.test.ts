import { describe, expect, it } from 'vitest';
import { courierMonthSummary, courierTimeIso, courierTimeStatus, localCourierDateTime } from '@/lib/courier-month';
import type { CourierTimeEntry } from '@/lib/courier-operations';
const entry = (shift_date: string, amount: number, paid_amount: number, exit_at: string | null): CourierTimeEntry => ({ id: shift_date + amount, courier_id: 'c', courier_name: 'Daniel', shift_date, shift_code: 'morning', scheduled_start: '11:00', scheduled_end: '14:00', entry_at: `${shift_date}T14:00:00Z`, exit_at, amount, paid_amount });
describe('planilha mensal dos entregadores', () => {
  it('conta dias e soma somente turnos encerrados', () => {
    expect(courierMonthSummary([entry('2026-12-01',60,60,'x'), entry('2026-12-01',70,20,'x'), entry('2026-12-02',60,0,null)])).toEqual({ days: 2, shifts: 3, open: 1, total: 130, paid: 80, pending: 50 });
  });
  it('identifica pago, parcial, pendente e em andamento', () => {
    expect([entry('d',60,60,'x'),entry('d',60,10,'x'),entry('d',60,0,'x'),entry('d',60,0,null)].map(courierTimeStatus)).toEqual(['Pago','Parcial','Pendente','Em andamento']);
  });
  it('usa horário de Brasília no ponto manual', () => {
    expect(courierTimeIso('2026-12-12T11:05')).toBe('2026-12-12T14:05:00.000Z');
    expect(localCourierDateTime('2026-12-12T14:05:00Z')).toBe('2026-12-12T11:05');
  });
});
