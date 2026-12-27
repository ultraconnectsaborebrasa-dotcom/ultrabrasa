import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultBusiness } from '@/lib/whatsapp-business';
import { SERVICE_RETURN_EVENING_MESSAGE, SERVICE_RETURN_MORNING_MESSAGE } from '@/lib/whatsapp-service-return';
import { personalizeNightMessage } from '@/lib/whatsapp-rulebot';

vi.mock('@/lib/whatsapp.server', () => ({ gateway: vi.fn(), sendText: vi.fn(), sendTyping: vi.fn(), digits: (s: string) => s }));
import { prepareServiceReturns, processJobs } from '@/lib/whatsapp-automation.server';
import { sendText, sendTyping } from '@/lib/whatsapp.server';

type Db = Parameters<typeof processJobs>[0];
const returnId = 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';

function fixture({ allowed = true, enabled = true, exhausted = false, previous = false, paused = false, expired = false, reserveError = false, shift = 'evening' as 'morning' | 'evening', name = 'Maria Silva' as string | null } = {}) {
  let claimed = false;
  let checks = 0;
  const updates: Record<string, unknown>[] = [];
  const rpc = vi.fn(async (name: string) => {
    if (name === 'wa_prepare_service_returns') return { data: reserveError ? null : 1, error: reserveError ? { message: 'Reservation unavailable' } : null };
    if (name === 'wa_service_return_allowed') { checks++; return { data: allowed, error: null }; }
    if (name !== 'wa_claim_job' || claimed) return { data: [], error: null };
    claimed = true;
    return { data: [{ id: 'job-return', phone: '557381840660', kind: 'text', dedup_key: `service-return:${returnId}`, payload: { automatic: true, serviceReturnId: returnId, shift, text: 'Texto antigo não pode substituir a mensagem de serviço' } }], error: null };
  });
  const db = {
    rpc,
    from(table: string) {
      let changed = false;
      const q = {
        select: () => q, eq: () => q, gte: () => q, in: () => q, limit: () => q,
        single: async () => ({ data: table === 'whatsapp_settings' ? { business: { ...defaultBusiness, stockExhausted: exhausted }, account_state: 'ok', auto_reply_enabled: enabled } : { name, automation_paused: paused, last_inbound_at: new Date(Date.now() - (expired ? 86400000 : 1000)).toISOString() }, error: null }),
        maybeSingle: async () => ({ data: previous ? { wa_message_id: 'wamid.saved', status: 'accepted' } : null, error: null }),
        update: (value: Record<string, unknown>) => { changed = true; updates.push(value); return q; },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: changed ? null : [], error: null }).then(resolve),
      };
      return q;
    },
  };
  return { db: db as unknown as Db, rpc, updates, checks: () => checks, disallow: () => { allowed = false; } };
}

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); });
afterEach(() => vi.useRealTimers());

describe('Retorno de atendimento sem promoção', () => {
  it('prepara retornos pelo processamento existente sem enviar diretamente', async () => {
    const { db, rpc } = fixture();
    await expect(prepareServiceReturns(db)).resolves.toBe(1);
    expect(rpc).toHaveBeenCalledWith('wa_prepare_service_returns');
    expect(sendText).not.toHaveBeenCalled();
  });
  it('não trata uma falha de reserva como sucesso', async () => {
    const { db } = fixture({ reserveError: true });
    await expect(prepareServiceReturns(db)).rejects.toThrow('Reservation unavailable');
  });
  it('envia apenas uma mensagem fixa após confirmar elegibilidade', async () => {
    const f = fixture({ shift: 'evening', name: 'Maria Silva' });
    vi.mocked(sendText).mockResolvedValue('wamid.return');
    const task = processJobs(f.db, 2);
    await vi.advanceTimersByTimeAsync(4000);
    await task;
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(sendText).toHaveBeenCalledWith(f.db, '557381840660', personalizeNightMessage(SERVICE_RETURN_EVENING_MESSAGE, 'Maria Silva'), { source: 'auto', replyTo: 'job-return', orderId: null });
    expect(f.checks()).toBe(3);
  });
  it('envia mensagem da manhã às 09:00 com marmita-do-dia e remove o marcador quando não há nome válido', async () => {
    const f = fixture({ shift: 'morning', name: '🙃' });
    vi.mocked(sendText).mockResolvedValue('wamid.return.morning');
    const task = processJobs(f.db, 2);
    await vi.advanceTimersByTimeAsync(4000);
    await task;
    expect(sendText).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(sendText).mock.calls[0]?.[2];
    expect(sent).toBe(personalizeNightMessage(SERVICE_RETURN_MORNING_MESSAGE, '🙃'));
    expect(sent).toContain('Bom dia! Tudo bem?');
    expect(sent).toContain('R$ 19,90');
    expect(sent).toContain('https://ultraconnectbrasa.com.br/marmita-do-dia');
    expect(sent).not.toContain('{{primeiro_nome}}');
  });
  it('não envia para contato inelegível no expediente ou já atendido', async () => {
    const f = fixture({ allowed: false });
    await processJobs(f.db, 1);
    expect(sendText).not.toHaveBeenCalled();
    expect(f.updates.some(u => u['state'] === 'cancelled')).toBe(true);
  });
  it.each([{ enabled: false }, { exhausted: true }, { paused: true }, { expired: true }])('respeita controles e janela: %j', async options => {
    const f = fixture(options);
    await processJobs(f.db, 1);
    expect(sendText).not.toHaveBeenCalled();
  });
  it('reconfere atividade humana e prazo depois da indicação de digitação', async () => {
    const f = fixture();
    vi.mocked(sendTyping).mockImplementationOnce(async () => { f.disallow(); });
    const task = processJobs(f.db, 1);
    await vi.advanceTimersByTimeAsync(4000);
    await task;
    expect(sendText).not.toHaveBeenCalled();
    expect(f.updates.some(u => u['state'] === 'cancelled')).toBe(true);
  });
  it('reutiliza o envio salvo em vez de repetir no replay', async () => {
    const f = fixture({ previous: true });
    await processJobs(f.db, 1);
    expect(sendText).not.toHaveBeenCalled();
    expect(f.updates.some(u => u['state'] === 'completed')).toBe(true);
  });
  it('preserva resultado ambíguo sem novo envio', async () => {
    const f = fixture();
    vi.mocked(sendText).mockRejectedValueOnce(new Error('Conexão interrompida'));
    const task = processJobs(f.db, 2);
    await vi.advanceTimersByTimeAsync(4000);
    await task;
    expect(sendText).toHaveBeenCalledTimes(1);
    expect(f.updates.some(u => u['state'] === 'unknown')).toBe(true);
  });
});