import { supabase } from '@/integrations/supabase/client';

export type CourierDirectSale = { id: string; number: number; quantity: number; amount: number; method: string; customer: string; created_at: string };
export type CourierDirectSaleOptions = { product_name: string | null; price: number | null; methods: string[]; sales: CourierDirectSale[] };
export type CourierDirectSaleResult = { number: number; quantity: number; amount: number; method: string; repeated: boolean };

/** Quantidade vendável: nunca passa das marmitas livres do entregador. */
export function directSaleQuantity(requested: number, free: number | null): number {
  const limit = Math.max(0, Math.min(50, Math.floor(free ?? 0)));
  if (!Number.isFinite(requested)) return Math.min(1, limit);
  return Math.max(Math.min(1, limit), Math.min(limit, Math.floor(requested)));
}

export function directSaleTotal(price: number | null, quantity: number): number {
  return Math.round(Number(price ?? 0) * quantity * 100) / 100;
}

export const courierDirectSalesQuery = () => ({
  queryKey: ['courier-direct-sales'],
  queryFn: async (): Promise<CourierDirectSaleOptions> => {
    const { data, error } = await supabase.rpc('read_courier_direct_sales');
    if (error) throw new Error(error.message);
    return data as unknown as CourierDirectSaleOptions;
  },
});

export async function submitCourierDirectSale(input: { requestId: string; quantity: number; method: string; customer: string }): Promise<CourierDirectSaleResult> {
  const { data, error } = await supabase.rpc('courier_direct_sale', { p_request: input.requestId, p_quantity: input.quantity, p_method: input.method, p_customer: input.customer.trim() });
  if (error) throw new Error(error.message);
  return data as unknown as CourierDirectSaleResult;
}
