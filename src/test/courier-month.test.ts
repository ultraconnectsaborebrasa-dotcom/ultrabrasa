import { describe, expect, it } from 'vitest';
import { courierPayrollBalance, courierPayrollPeriod, courierMoneyInput, courierMonthSummary, courierTimeIso, courierTimeStatus, localCourierDateTime } from '@/lib/courier-month';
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

describe('pagamentos semanais e descontos', () => {
 it('inclui segunda a domingo mesmo na virada do mês e ano', () => {
  expect(courierPayrollPeriod('week','2027-01-01','2027-01')).toEqual({start:'2026-12-28',end:'2027-01-03',months:['2026-12','2027-01']});
 });
 it('divide o mês em quinzenas: 1 a 15 e 16 ao último dia', () => {
  expect(courierPayrollPeriod('fortnight','2026-12-15','2026-01')).toEqual({start:'2026-12-01',end:'2026-12-15',months:['2026-12']});
  expect(courierPayrollPeriod('fortnight','2026-12-16','2026-01')).toEqual({start:'2026-12-16',end:'2026-12-31',months:['2026-12']});
  expect(courierPayrollPeriod('fortnight','2027-02-20','2026-01')).toEqual({start:'2027-02-16',end:'2027-02-28',months:['2027-02']});
 });
 it('permite visão mensal incluindo o último dia', () => {
  expect(courierPayrollPeriod('month','2026-12-14','2026-02')).toEqual({start:'2026-02-01',end:'2026-02-28',months:['2026-02']});
 });
 it('aceita valores brasileiros sem perder centavos', () => {
  expect(['19,90','1.000,50','60.00','1.000','0'].map(courierMoneyInput)).toEqual([19.9,1000.5,60,1000,0]);
  expect(Number.isNaN(courierMoneyInput(''))).toBe(true);
  expect(Number.isNaN(courierMoneyInput('19,999'))).toBe(true);
 });
 it('desconta do pendente sem mudar pagamentos e ignora removidos', () => {
  const entries=[entry('2026-12-14',60,20,'x'),entry('2026-12-15',60,0,'x'),entry('2026-12-16',60,0,null)];
  expect(courierPayrollBalance(entries,[{amount:19.9,cancelled_at:null},{amount:30,cancelled_at:'x'}])).toMatchObject({total:120,paid:20,pending:100,discounts:19.9,payable:80.1,excess:0});
  expect(entries[0]?.paid_amount).toBe(20);
 });
 it('desconta somente a parte ainda pendente de um consumo da comanda', () => {
  expect(courierPayrollBalance([entry('2026-12-14',60,0,'x')],[{amount:39.8,settled_amount:10,cancelled_at:null}])).toMatchObject({discounts:29.8,payable:30.2,excess:0});
 });
 it('não mostra pagamento negativo e informa desconto excedente', () => {
  expect(courierPayrollBalance([entry('2026-12-14',60,20,'x')],[{amount:50,cancelled_at:null}])).toMatchObject({payable:0,excess:10});
 });
});
