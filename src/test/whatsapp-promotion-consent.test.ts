import { afterEach, describe, expect, it, vi } from 'vitest';
import { isPromotionChoice, isPromotionOpening, PROMOTION_INVITATION } from '@/lib/whatsapp-promotion-consent';
import { promotionOpeningText, recordPromotionInvitation } from '@/lib/whatsapp-promotion-consent.server';
import { processEvent } from '@/lib/whatsapp.server';
import * as whatsapp from '@/lib/whatsapp.server';
import { processJobs } from '@/lib/whatsapp-automation.server';
import { conversationDraftSchema, defaultBusiness, missingOrderFields } from '@/lib/whatsapp-business';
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
  it.each(['first-contact:today', 'night:wamid', 'delivery-time-menu:wamid', 'campaign:today:afternoon:1:phone'])('inclui convite somente na abertura %s', key => expect(isPromotionOpening(key)).toBe(true));
  it.each(['first-contact-reminder:today', 'accepted:order', 'accepted:order:pix-key', 'attachment-ack:wamid', 'reply:wamid', 'confirmation-reminder:version', 'store-location-pin:wamid'])('preserva %s sem convite', key => expect(isPromotionOpening(key)).toBe(false));

  it('acrescenta o convite opcional à mensagem existente, sem criar outro envio', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T14:00:00Z'));
    const { db, rpc } = dbWithRpc(true);
    expect(await promotionOpeningText(db, '5573999990000', 'job', 'first-contact:today', 'Olá! Cardápio')).toBe(`Olá! Cardápio\n\n${PROMOTION_INVITATION}`);
    expect(rpc).toHaveBeenCalledWith('wa_prepare_promotion_invitation', { _phone: '5573999990000', _job: 'job', _text: PROMOTION_INVITATION });
  });
  it('não repete o convite para cliente já consultado ou autorizado', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T14:00:00Z'));
    const { db } = dbWithRpc(false);
    expect(await promotionOpeningText(db, 'phone', 'job', 'first-contact:today', 'Olá')).toBe('Olá');
  });
  it('não pede autorização com loja fechada', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-13T02:00:00Z'));
    const { db, rpc } = dbWithRpc(true);
    expect(await promotionOpeningText(db, 'phone', 'job', 'first-contact:today', 'Olá')).toBe('Olá');
    expect(rpc).not.toHaveBeenCalled();
  });
  it('recupera a prova do convite pelo envio já aceito, sem reenviar', async () => {
    const { db, rpc } = dbWithRpc(true);
    await recordPromotionInvitation(db, 'phone', 'job', 'first-contact:today', 'wamid.sent');
    expect(rpc).toHaveBeenCalledWith('wa_record_promotion_invitation', { _phone: 'phone', _job: 'job', _provider_id: 'wamid.sent' });
  });
  it('não oculta falha ao preparar a autorização', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T14:00:00Z'));
    const db = { rpc: async () => ({ data: null, error: { message: 'Falha de armazenamento' } }) } as unknown as Db;
    await expect(promotionOpeningText(db, 'phone', 'job', 'first-contact:today', 'Olá')).rejects.toThrow('Falha de armazenamento');
  });

  it.each(['QUERO PROMOÇÕES', 'NÃO QUERO PROMOÇÕES', 'SAIR PROMOÇÕES'])('grava %s sem interpretar como pedido nem depender do robô ligado', async text => {
    const { db, rpc } = dbWithRpc(true);
    await processEvent(db, 'whatsapp.message', { entry: [{ changes: [{ value: { messages: [{ id: 'wamid.choice', from: '5573999990000', type: 'text', timestamp: '1797073200', text: { body: text } }] } }] }] });
    expect(rpc.mock.calls.map(call => call[0])).toEqual(['wa_store_inbound', 'wa_record_promotion_choice']);
    expect(rpc).toHaveBeenLastCalledWith('wa_record_promotion_choice', { _phone: '5573999990000', _inbound_id: 'wamid.choice' });
  });

  it('o processador envia uma abertura com convite, grava a prova e mantém o lembrete normal', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T14:00:00Z'));
    const send = vi.spyOn(whatsapp, 'sendText').mockResolvedValue('wamid.opening');
    vi.spyOn(whatsapp, 'sendTyping').mockResolvedValue();
    const queued: unknown[] = [];
    const job = { id: 'job', phone: '5573999990000', kind: 'text', dedup_key: 'first-contact:today', payload: { text: FIRST_CONTACT_MESSAGE, automatic: true, inboundId: 'wamid.in', attendanceStartedAt: 'today' } };
    const rpc = vi.fn(async (name: string, _args?: unknown) => ({ data: name === 'wa_claim_job' ? [job] : name === 'wa_prepare_promotion_invitation' ? true : null, error: null }));
    const db = {
      rpc,
      from(table: string) {
        let direction = '';
        const q = {
          select: () => q, eq: (field: string, value: string) => { if (field === 'direction') direction = value; return q; }, gte: () => q, order: () => q, limit: () => q, update: () => q,
          single: async () => ({ data: table === 'whatsapp_settings' ? { business: defaultBusiness, auto_reply_enabled: true, account_state: 'ok' } : { automation_paused: false, last_inbound_at: new Date().toISOString(), attendance_started_at: 'today' }, error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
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
    expect(send).toHaveBeenCalledWith(db, job.phone, `${FIRST_CONTACT_MESSAGE}\n\n${PROMOTION_INVITATION}`, { source: 'auto', replyTo: 'job', orderId: null });
    expect(rpc).toHaveBeenCalledWith('wa_record_promotion_invitation', { _phone: job.phone, _job: 'job', _provider_id: 'wamid.opening' });
    expect(queued).toHaveLength(1);
  });
});