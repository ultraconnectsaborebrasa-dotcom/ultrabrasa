import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/whatsapp.server', () => ({
  downloadWhatsAppMedia: vi.fn(async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: 'image/jpeg' })),
}));

import { processReceipt } from '@/lib/payment-receipts.server';

describe('vinculação de comprovante por telefone brasileiro', () => {
  it('vincula comprovante sem 9º dígito ao pedido do cardápio salvo com 9º dígito', async () => {
    let queriedPhones: string[] = [];
    let recordedInput: Record<string, unknown> | null = null;
    const db = {
      from: (table: string) => {
        const q = {
          select: () => q,
          eq: () => q,
          neq: () => q,
          in: (_col: string, values: string[]) => { if (table === 'whatsapp_order_requests') queriedPhones = values; return q; },
          gte: () => Promise.resolve({
            data: [{ id: 'req-catalog-1', order_id: 'wa-req-catalog-1', quoted_total: 19.9, created_at: '2026-12-23T15:47:27Z', status: 'accepted', request: { payment: 'Pix' } }],
            error: null,
          }),
          limit: () => Promise.resolve({ data: [], error: null }),
          maybeSingle: () => Promise.resolve({ data: null, error: null }),
          single: () => Promise.resolve({
            data: table === 'whatsapp_messages'
              ? { id: 'msg-1', wa_message_id: 'wamid-1', phone: '557398212004', media_id: 'media-1', direction: 'in' }
              : table === 'pdv_state'
                ? { data: { orders: [{ id: 'wa-req-catalog-1', payments: [], status: 'pronto' }] } }
                : { state: 'review', request_id: 'req-catalog-1', order_id: 'wa-req-catalog-1', storage_path: 'msg-1.jpg' },
            error: null,
          }),
        };
        return q;
      },
      storage: { from: () => ({ upload: async () => ({ error: null }) }) },
      rpc: async (_name: string, params: { _input: Record<string, unknown> }) => {
        recordedInput = params._input;
        return { data: 'receipt-1', error: null };
      },
    };

    await processReceipt(db as never, 'wamid-1');

    expect(queriedPhones).toEqual(['557398212004', '5573998212004']);
    expect(recordedInput).toMatchObject({ message: 'msg-1', request: 'req-catalog-1' });
  });
});