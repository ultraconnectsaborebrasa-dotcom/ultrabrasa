import { afterEach, describe, expect, it, vi } from 'vitest';
import { defaultBusiness } from '@/lib/whatsapp-business';
import { HANDOFF_MESSAGE, FIRST_CONTACT_MESSAGE } from '@/lib/whatsapp-rulebot';

vi.mock('@/lib/whatsapp.server', () => ({
  gateway: vi.fn(), sendText: vi.fn(), sendTyping: vi.fn(), digits: (s: string) => s,
}));
vi.mock('@lovable.dev/ai-gateway', () => ({ generateResponse: vi.fn(), GatewayError: class GatewayError extends Error {} }));
vi.mock('@/lib/payment-receipts.server', () => ({ processReceipt: vi.fn() }));

import { processJobs } from '@/lib/whatsapp-automation.server';
import { sendText } from '@/lib/whatsapp.server';

type Db = Parameters<typeof processJobs>[0];
type Job = { id: string; phone: string; kind: string; dedup_key: string; payload: Record<string, unknown> };

function mockDb(job: Job, { paused = false, latestInbound = 'wamid.old', stockExhausted = false, attendanceStartedAt = '2026-12-08T14:11:22+00:00', confirmedAt = '' } = {}) {
  const updates: Record<string, unknown>[] = [];
  const queued: Record<string, unknown>[] = [];
  let claims = 0;
  const db = {
    from(table: string) {
      let direction = '';
      let update: Record<string, unknown> | undefined;
      const q = {
        select: () => q,
        eq: (field: string, value: string) => { if (field === 'direction') direction = value; return q; },
        gte: () => q,
        in: () => q,
        order: () => q,
        limit: () => q,
        single: async () => ({
          data: table === 'whatsapp_settings'
            ? { business: { ...defaultBusiness, stockExhausted }, account_state: 'ok', auto_reply_enabled: true }
            : { automation_paused: paused, attendance_started_at: attendanceStartedAt, last_inbound_at: new Date().toISOString() },
          error: null,
        }),
        maybeSingle: async () => ({ data: null, error: null }),
        update: (data: Record<string, unknown>) => { update = data; updates.push(data); return q; },
        upsert: async (data: Record<string, unknown>) => { queued.push(data); return { data: null, error: null }; },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({
          data: update ? null : table === 'whatsapp_conversations' && confirmedAt ? [{ order_confirmed_at: confirmedAt }] : table === 'whatsapp_messages' && direction === 'in' ? [{ wa_message_id: latestInbound }] : [],
          error: null,
        }).then(resolve),
      };
      return q;
    },
    rpc: async () => ({ data: claims++ === 0 ? [job] : [], error: null }),
  };
  return { db: db as unknown as Db, updates, queued };
}

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });

describe('Sequências e transferência do roteiro geral', () => {
  it.each(['interpret','text','document'])('cancela %s quando o número equivalente já confirmou pedido no turno', async kind => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T15:27:00Z'));
    const job={id:'samia',phone:'557381291386',kind,dedup_key:`${kind}:inbound`,payload:{automatic:true,text:'Faça outro pedido'}};
    const {db,updates,queued}=mockDb(job,{confirmedAt:'2026-12-15T15:20:35Z'});
    await processJobs(db,1);
    expect(sendText).not.toHaveBeenCalled();
    expect(queued).toEqual([]);
    expect(updates).toContainEqual(expect.objectContaining({state:'cancelled'}));
  });
  it('mantém mensagens manuais da equipe depois da confirmação', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-15T15:27:00Z'));
    const job={id:'manual',phone:'557381291386',kind:'text',dedup_key:'manual:staff',payload:{automatic:false,text:'Estamos conferindo seu adicional'}};
    const {db}=mockDb(job,{confirmedAt:'2026-12-15T15:20:35Z'});
    await processJobs(db,1);
    expect(sendText).toHaveBeenCalledWith(db,job.phone,job.payload.text,{source:'pdv',replyTo:job.id,orderId:null});
  });

  it('envia uma única abertura quando Oi é seguido de Bom dia antes do envio', async () => {
    vi.useFakeTimers();
    vi.mocked(sendText).mockResolvedValue('wamid.sent');
    const job = { id: 'opening', phone: '557381840660', kind: 'text', dedup_key: 'first-contact:2026-12-08T14:11:22+00:00:557381840660', payload: { text: FIRST_CONTACT_MESSAGE, automatic: true, inboundId: 'wamid.oi', attendanceStartedAt: '2026-12-08T14:11:22+00:00' } };
    const { db, queued, updates } = mockDb(job, { latestInbound: 'wamid.bom-dia' });
    const processing = processJobs(db, 1);
    await vi.advanceTimersByTimeAsync(4000);
    await processing;
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText).toHaveBeenCalledWith(db, '557381840660', FIRST_CONTACT_MESSAGE, { source: 'auto', replyTo: 'opening', orderId: null });
    expect(updates.some(update => update['state'] === 'completed')).toBe(true);
    expect(queued).toHaveLength(1);
    expect(queued[0]?.['payload']).toMatchObject({ inboundId: 'wamid.bom-dia' });
  });

  it('não envia abertura de um atendimento anterior', async () => {
    const job = { id: 'old-opening', phone: '557381840660', kind: 'text', dedup_key: 'first-contact:old', payload: { text: FIRST_CONTACT_MESSAGE, automatic: true, inboundId: 'wamid.old', attendanceStartedAt: '2026-12-07T14:11:22+00:00' } };
    const { db, updates } = mockDb(job);
    await processJobs(db, 1);
    expect(sendText).not.toHaveBeenCalled();
    expect(updates.some(update => update['state'] === 'cancelled')).toBe(true);
  });

  it('não envia a abertura depois de atendimento humano assumir', async () => {
    const job = { id: 'paused-opening', phone: '557381840660', kind: 'text', dedup_key: 'first-contact:current', payload: { text: FIRST_CONTACT_MESSAGE, automatic: true, inboundId: 'wamid.oi', attendanceStartedAt: '2026-12-08T14:11:22+00:00' } };
    const { db, updates } = mockDb(job, { paused: true, latestInbound: 'wamid.bom-dia' });
    await processJobs(db, 1);
    expect(sendText).not.toHaveBeenCalled();
    expect(updates.some(update => update['state'] === 'cancelled')).toBe(true);
  });
  it('cancela respostas normais pendentes quando o estoque é marcado como esgotado', async () => {
    const job = { id: 'job-sold-out', phone: '5573999999999', kind: 'text', dedup_key: 'reply:wamid.old', payload: { text: 'Continue seu pedido', automatic: true } };
    const { db, updates } = mockDb(job, { stockExhausted: true });
    await processJobs(db, 1);
    expect(sendText).not.toHaveBeenCalled();
    expect(updates.some(update => update['state'] === 'cancelled')).toBe(true);
  });

  it('cancela uma parte pendente quando o cliente responde durante a sequência', async () => {
    const job = { id: 'job-1', phone: '5573999999999', kind: 'text', dedup_key: 'campaign:today:afternoon:1:phone', payload: { text: 'Parte pendente', inboundId: 'wamid.old', automatic: true } };
    const { db, updates } = mockDb(job, { latestInbound: 'wamid.new' });
    await processJobs(db, 1);
    expect(sendText).not.toHaveBeenCalled();
    expect(updates.some(update => update['state'] === 'cancelled')).toBe(true);
  });

  it('aguarda três segundos entre partes quando não há nova resposta', async () => {
    vi.useFakeTimers();
    vi.mocked(sendText).mockResolvedValue('wamid.sent');
    const job = { id: 'job-1', phone: '5573999999999', kind: 'text', dedup_key: 'campaign:today:afternoon:1:phone', payload: { text: 'Parte atual', inboundId: 'wamid.old', automatic: true } };
    const { db } = mockDb(job);
    const processing = processJobs(db, 1);
    await vi.advanceTimersByTimeAsync(2999);
    expect(sendText).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await processing;
    expect(sendText).toHaveBeenCalledTimes(1);
  });

  it('envia o aviso de transferência mesmo pausando o restante da automação', async () => {
    vi.useFakeTimers();
    vi.mocked(sendText).mockResolvedValue('wamid.handoff');
    const job = { id: 'job-1', phone: '5573999999999', kind: 'text', dedup_key: 'handoff:wamid.old', payload: { text: HANDOFF_MESSAGE, automatic: true } };
    const { db } = mockDb(job, { paused: true });
    const processing = processJobs(db, 1);
    await vi.advanceTimersByTimeAsync(3000);
    await processing;
    expect(sendText).toHaveBeenCalledWith(db, '5573999999999', HANDOFF_MESSAGE, { source: 'auto', replyTo: 'job-1', orderId: null });
  });
});
