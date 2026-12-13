import { afterEach, describe, expect, it, vi } from 'vitest';
import { processJobs } from '@/lib/whatsapp-automation.server';
import { defaultBusiness } from '@/lib/whatsapp-business';

afterEach(() => vi.useRealTimers());
describe('retorno do encerramento temporário', () => {
  it.each([
    { until: '2026-12-13T07:00:00Z', expire: true },
    { until: '2026-12-13T07:00:01Z', expire: false },
    { until: null, expire: false },
  ])('respeita o prazo salvo: $until', async ({ until, expire }) => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-13T07:00:00Z'));
    const rpc = vi.fn(async (_name: string) => ({ data: [], error: null }));
    const q = { select: () => q, eq: () => q, single: async () => ({ data: { business: defaultBusiness, auto_reply_enabled: true, account_state: 'ok', stock_exhausted_until: until }, error: null }) };
    const db = { rpc, from: () => q } as unknown as Parameters<typeof processJobs>[0];
    await processJobs(db, 1);
    expect(rpc.mock.calls.some(([name]) => name === 'expire_whatsapp_stock_exhausted')).toBe(expire);
    expect(rpc).toHaveBeenLastCalledWith('wa_claim_job');
  });
});
