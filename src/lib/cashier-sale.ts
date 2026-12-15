import { supabase } from '@/integrations/supabase/client';

export type CashierSaleResult = { number: number; id?: string; status?: string; total?: number; employeeName?: string };
export type CashierPayment = { method: string; amount: number };

export async function submitCashierEmployeeSale(request: Record<string, unknown>, person: string, entryId: string): Promise<CashierSaleResult> {
  if (!person || !entryId) throw new Error('Selecione o funcionário para descontar');
  const { data, error } = await supabase.rpc('submit_pdv_cashier_employee', { request: request as never, p_person: person, p_entry: entryId });
  if (error) throw error;
  return data as unknown as CashierSaleResult;
}

export async function submitCashierSale(
  request: Record<string, unknown>,
  paymentMethod?: string,
  destination: 'kitchen' | 'direct' = 'kitchen',
  payments?: CashierPayment[],
): Promise<CashierSaleResult> {
  if (payments) {
    if (payments.length !== 2 || payments[0]?.method === payments[1]?.method || payments.some(p => !p.method || !Number.isFinite(p.amount) || p.amount <= 0)) {
      throw new Error('Confira as duas formas de pagamento e seus valores');
    }
    const { data, error } = await supabase.rpc('submit_pdv_cashier_split', { request: request as never, p_payments: payments, p_direct: destination === 'direct' });
    if (error) throw error;
    return data as unknown as CashierSaleResult;
  }
  const paid = Boolean(paymentMethod);
  if (destination === 'direct' && !paid) throw new Error('Selecione a forma de pagamento');
  const functionName = destination === 'direct'
    ? 'submit_pdv_cashier_direct_paid'
    : paid ? 'submit_pdv_cashier_paid' : 'submit_pdv_operator_with_contact';
  const { data, error } = await supabase.rpc(
    (request['discount'] !== undefined || request['extraFee'] !== undefined ? 'submit_pdv_cashier_adjusted' : functionName) as never,
    (request['discount'] !== undefined || request['extraFee'] !== undefined
      ? { request, p_payment_method: paymentMethod ?? null, p_direct: destination === 'direct' }
      : paid ? { request, payment_method: paymentMethod } : { request }) as never,
  );
  if (error) throw error;
  return data as unknown as CashierSaleResult;
}
