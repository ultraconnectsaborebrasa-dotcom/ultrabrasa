import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';

export type PendingReceipt = Database['public']['Tables']['payment_receipts']['Row'];
export const EMPTY_RECEIPTS: PendingReceipt[] = [];
const GROUP_SIZE = 25;
const PAGE_SIZE = 100;

// Bound the URL and paginate the combined result, not just its first 100 rows.
// The old individual card exposed at most the newest 100 receipts per order.
export function receiptOrderIds(ids: readonly string[]): string[] {
  return [...new Set(ids.filter(Boolean))].sort();
}
type ReadPage = (ids: string[], from: number, to: number) => Promise<PendingReceipt[]>;
export async function readPendingOrderReceipts(ids: readonly string[], readPage: ReadPage): Promise<Map<string, PendingReceipt[]>> {
  const result = new Map<string, PendingReceipt[]>();
  const unique = receiptOrderIds(ids);
  for (let start = 0; start < unique.length; start += GROUP_SIZE) {
    const group = unique.slice(start, start + GROUP_SIZE);
    const allowed = new Set(group);
    const seen = new Set<string>();
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await readPage(group, offset, offset + PAGE_SIZE - 1);
      for (const receipt of page) {
        if (!receipt.order_id || !allowed.has(receipt.order_id) ||
          !['unverified', 'review'].includes(receipt.state) || seen.has(receipt.id)) continue;
        seen.add(receipt.id);
        const rows = result.get(receipt.order_id) ?? [];
        if (rows.length < PAGE_SIZE) rows.push(receipt);
        result.set(receipt.order_id, rows);
      }
      if (page.length < PAGE_SIZE) break;
    }
  }
  return result;
}

// Own this hook once in a payments screen, not once per card. No storage or
// sharing across sessions; RLS still applies to every request.
export function usePendingOrderReceipts(ids: readonly string[], enabled = true) {
  const orderIds = receiptOrderIds(ids);
  const query = useQuery({
    queryKey: ['pending-order-receipts', orderIds],
    enabled: enabled && orderIds.length > 0,
    queryFn: ({ signal }) => readPendingOrderReceipts(orderIds, async (group, from, to) => {
      if (signal.aborted) throw new Error('Consulta cancelada');
      const { data, error } = await supabase.from('payment_receipts').select('*')
        .in('order_id', group).in('state', ['unverified', 'review'])
        .order('received_at', { ascending: false }).order('id', { ascending: false })
        .range(from, to).abortSignal(signal);
      if (error) throw new Error(error.message);
      return data;
    }),
    refetchInterval: 4000,
    refetchIntervalInBackground: false,
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return {
    byOrder: query.data,
    isError: enabled && query.isError,
    refresh: async () => { await query.refetch(); },
  };
}
