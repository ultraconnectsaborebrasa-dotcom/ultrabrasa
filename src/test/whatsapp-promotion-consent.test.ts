import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPromotionChoice, isPromotionReplyCandidate } from '@/lib/whatsapp-promotion-consent';
import { processEvent } from '@/lib/whatsapp.server';
import * as whatsapp from '@/lib/whatsapp.server';
import { processJobs } from '@/lib/whatsapp-automation.server';
import { conversationDraftSchema, defaultBusiness, missingOrderFields } from '@/lib/whatsapp-business';
import { orderConfirmedMessage } from '@/lib/whatsapp-confirmation';
import { FIRST_CONTACT_MESSAGE, ruleParse } from '@/lib/whatsapp-rulebot';

type Db = Parameters<typeof processEvent>[0];
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

function dbWithRpc(allowed: boolean) {
  const rpc = vi.fn(async (_name: string, _args: unknown) => ({ data: allowed, error: null }));
  return { db: { rpc } as unknown as Db, rpc };
}

describe('Autorização explícita de promoções', () => {
  it.each(['QUERO PROMOÇÕES', 'quero promocoes', ' NÃO  QUERO PROMOÇÕES ', 'SAIR PROMOÇÕES'])('reconhece o comando %s', text => expect(isPromotionChoice(text)).toBe(true));
  it.each(['sim', 'ok', 'não', 'quero uma marmita', 'quero promoções e 2 marmitas', 'pode confirmar', 'quero'])('não usa %s como autorização', text => expect(isPromotionChoice(text)).toBe(false));
  it.each(['QUERO PROMOÇÕES', 'NÃO QUERO PROMOÇÕES', 'SAIR PROMOÇÕES'])('não incorpora %s ao rascunho quando relê a conversa', text => {
    const draft = conversationDraftSchema.parse({ items: [{ productId: 'm', qty: 1, note: '' }], type: 'Delivery', payment: 'Pix', address: { street: 'Rua Flores', number: '10', neighborhood: 'Centro' } });
    const parsed = ruleParse(text, draft, 'm', missingOrderFields(draft));
    expect(parsed.draft).toEqual(draft);
    expect(parsed.extracted).toBe(false);
    expect(parsed.confirms).toBe(false);
  });
  it.each(['sim', 'SIM', 'não', 'nao'])('considera %s somente para verificação de contexto', text => {
    expect(isPromotionReplyCandidate(text)).toBe(true);
    expect(isPromotionChoice(text)).toBe(false);
  });
  it.each(['sim, pode confirmar o pedido', 'não quero cebola', 'sim e 2 marmitas'])('não confunde %s com resposta ao convite', text => {
    expect(isPromotionReplyCandidate(text)).toBe(false);
  });
  it.each(['sim', 'não'])('consome %s apenas quando o convite é comprovado', async text => {
    const { db, rpc } = dbWithRpc(true);
    await processEvent(db, 'whatsapp.message', { entry: [{ changes: [{ value: { messages: [{ id: 'wamid.choice', from: '5573999990000', type: 'text', timestamp: '1797073200', text: { body: text } }] } }] }] });
    expect(rpc.mock.calls.map(call => call[0])).toEqual(['wa_store_inbound', 'wa_record_promotion_choice']);
  });
  it('sim sem convite continua o fluxo normal sem registrar autorização', async () => {
    const rpc = vi.fn(async () => ({ data: false, error: null }));
    const q = { select: () => q, eq: () => q, single: async () => ({ data: { auto_reply_enabled: false }, error: null }) };
    const db = { rpc, from: () => q } as unknown as Db;
    await processEvent(db, 'whatsapp.message', { entry: [{ changes: [{ value: { messages: [{ id: 'wamid.order', from: '5573999990000', type: 'text', timestamp: '1797073200', text: { body: 'sim' } }] } }] }] });
    expect(rpc).toHaveBeenCalledWith('wa_record_promotion_choice', { _phone: '5573999990000', _inbound_id: 'wamid.order' });
    expect(rpc).not.toHaveBeenCalledWith('wa_record_promotion_invitation', expect.anything());
  });

  it.each(['QUERO PROMOÇÕES', 'NÃO QUERO PROMOÇÕES', 'SAIR PROMOÇÕES'])('grava %s sem interpretar como pedido nem depender do robô ligado', async text => {
    const { db, rpc } = dbWithRpc(true);
    await processEvent(db, 'whatsapp.message', { entry: [{ changes: [{ value: { messages: [{ id: 'wamid.choice', from: '5573999990000', type: 'text', timestamp: '1797073200', text: { body: text } }] } }] }] });
    expect(rpc.mock.calls.map(call => call[0])).toEqual(['wa_store_inbound', 'wa_record_promotion_choice']);
    expect(rpc).toHaveBeenLastCalledWith('wa_record_promotion_choice', { _phone: '5573999990000', _inbound_id: 'wamid.choice' });
  });

  it.each([false, true])('o processador nunca inclui convite automático (aceite=%s)', async confirmation => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T14:00:00Z'));
    const send = vi.spyOn(whatsapp, 'sendText').mockResolvedValue('wamid.opening');
    vi.spyOn(whatsapp, 'sendTyping').mockResolvedValue();
    const queued: unknown[] = [];
    const job = { id: 'job', phone: '5573999990000', kind: 'text', dedup_key: confirmation ? 'accepted:order' : 'first-contact:today', payload: { text: FIRST_CONTACT_MESSAGE, automatic: !confirmation, inboundId: 'wamid.in', attendanceStartedAt: 'today', ...(confirmation ? { orderId: 'order' } : {}) } };
    const rpc = vi.fn(async (name: string, _args?: unknown) => ({ data: name === 'wa_claim_job' ? [job] : name === 'wa_prepare_promotion_invitation' ? true : null, error: null }));
    const db = {
      rpc,
      from(table: string) {
        let direction = '';
        const q = {
          select: () => q, eq: (field: string, value: string) => { if (field === 'direction') direction = value; return q; }, gte: () => q, in: () => q, order: () => q, limit: () => q, update: () => q,
          single: async () => ({ data: table === 'whatsapp_settings' ? { business: defaultBusiness, auto_reply_enabled: true, account_state: 'ok' } : { automation_paused: confirmation, automation_pause_reason: confirmation ? 'order_confirmed' : null, last_inbound_at: new Date().toISOString(), attendance_started_at: 'today' }, error: null }),
          maybeSingle: async () => ({ data: table === 'whatsapp_order_requests' ? { status: 'accepted', id: 'request' } : null, error: null }),
          upsert: async (value: unknown) => { queued.push(value); return { data: null, error: null }; },
          then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: direction === 'in' ? [{ wa_message_id: 'wamid.in' }] : [], error: null }).then(resolve),
        };
        return q;
      },
    } as unknown as Db;
    const processing = processJobs(db, 1);
    await vi.advanceTimersByTimeAsync(4000);
    await processing;
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(db, job.phone, confirmation ? orderConfirmedMessage() : FIRST_CONTACT_MESSAGE, { source: confirmation ? 'pdv' : 'auto', replyTo: 'job', orderId: confirmation ? 'order' : null });
    expect(rpc.mock.calls.some(call => call[0] === 'wa_prepare_promotion_invitation')).toBe(false);
    expect(rpc.mock.calls.some(call => call[0] === 'wa_record_promotion_invitation')).toBe(false);
    expect(queued).toHaveLength(confirmation ? 0 : 1);
  });
});
