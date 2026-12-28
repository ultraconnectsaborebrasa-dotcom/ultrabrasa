import { afterEach, describe, expect, it, vi } from 'vitest';
import { conversationDraftSchema, defaultBusiness } from '@/lib/whatsapp-business';
import { NIGHT_MESSAGE, NIGHT_MENU_MESSAGE, AFTERNOON_MESSAGES, CLOSING_MESSAGE, HANDOFF_MESSAGE, FIRST_CONTACT_MESSAGE, prefersManualOrder, STORE_LOCATION_MESSAGE, STORE_LOCATION, STORE_LOCATION_MAPS_MESSAGE, DELIVERY_TIME_MESSAGE } from '@/lib/whatsapp-rulebot';
import { STOCK_EXHAUSTED_MESSAGE, SABBATH_STOCK_EXHAUSTED_MESSAGE } from '@/lib/whatsapp-stock-exhausted';
import { PROMOTION_INVITATION } from '@/lib/whatsapp-promotion-consent';
vi.mock('@/lib/whatsapp.server', () => ({ gateway: vi.fn(), sendText: vi.fn(), sendTyping: vi.fn(), digits: (s: string) => s }));
vi.mock('@lovable.dev/ai-gateway', () => ({ generateResponse: vi.fn(), GatewayError: class GatewayError extends Error {} }));
import { generateResponse } from '@lovable.dev/ai-gateway';
import { processJobs } from '@/lib/whatsapp-automation.server';

function attendance(whatsappName: string | null = null, stockExhausted = false, circuitPaused = false, newAttendance = false, autoAck = true) {
  let draft = conversationDraftSchema.parse({});
  let version = 0;
  let inbound = { body: '', wa_message_id: '', direction: 'in', kind: 'text', created_at: '' };
  let claim: unknown[] = [];
  let paused = false;
  let pauseReason: string | null = null;
  let confirmedAt: string | null = null;
  let attendanceStartedAt: string | null = null;
  let finished = false;
  const queued: { dedup_key: string; next_attempt_at?: string; payload: { text?: string; summaryVersion?: number; summaryTotal?: number; location?: typeof STORE_LOCATION } }[] = [];
  const outbound: { body: string; created_at: string }[] = [];
  const requests: string[] = [];
  const cancelledAutomaticJobs: Record<string, unknown>[] = [];
  const revivedJobs: Record<string, unknown>[] = [];
  const db = {
    from(table: string) {
      let update: Record<string, unknown> | undefined;
      let direction = '';
      let body = '';
      let bodyPrefix = '';
      let createdAfter = '';
      const q = {
        select: () => q, order: () => q, limit: () => q, like: (field: string, value: string) => { if (field === 'body') bodyPrefix = value.replace(/%$/, ''); return q; }, is: () => q, in: () => q,
        gte: (field: string, value: string) => { if (field === 'created_at') createdAfter = value; return q; },
        eq: (field: string, value: string) => { if (field === 'direction') direction = value; if (field === 'body') body = value; return q; },
        update: (data: Record<string, unknown>) => { update = data; return q; },
        upsert: async (job: typeof queued[number]) => { if (!queued.some(j => j.dedup_key === job.dedup_key)) queued.push(job); return { data: null, error: null }; },
        maybeSingle: async () => ({ data: null, error: null }),
        single: async () => ({ error: null, data: table === 'whatsapp_settings'
          ? { business: { ...defaultBusiness, lunchProductId: 'm', pixKey: 'configured', stockExhausted, circuitPaused }, auto_reply_enabled: true, account_state: 'ok' }
          : table === 'pdv_state' ? { products: [{ id: 'm', name: 'Marmita', price: 19.9, stock: null, active: true }] }
          : { name: whatsappName, draft, draft_version: version, automation_paused: paused, automation_pause_reason: pauseReason, order_confirmed_at: confirmedAt, attendance_status: finished ? 'finished' : paused ? 'in_service' : 'new', assigned_to: null, last_inbound_at: inbound.created_at, attendance_started_at: attendanceStartedAt } }),
        then: (resolve: (value: unknown) => unknown) => {
          if (update?.['draft']) { draft = conversationDraftSchema.parse(update['draft']); version += 1; }
          if (update && 'automation_paused' in update) paused = Boolean(update['automation_paused']);
          if (update && 'automation_pause_reason' in update) pauseReason = update['automation_pause_reason'] as string | null;
          if (update && 'order_confirmed_at' in update) confirmedAt = update['order_confirmed_at'] as string | null;
          if (update && 'attendance_started_at' in update) attendanceStartedAt = update['attendance_started_at'] as string;
          if (update && table === 'whatsapp_jobs' && update['state'] === 'cancelled') cancelledAutomaticJobs.push(update);
          if (update && table === 'whatsapp_jobs' && update['state'] === 'pending') revivedJobs.push(update);
          const messages = direction === 'out' ? outbound.filter(message => (!body || message.body === body) && (!bodyPrefix || message.body.startsWith(bodyPrefix)) && (!createdAfter || Date.parse(message.created_at) >= Date.parse(createdAfter))) : [inbound];
          return Promise.resolve({ error: null, data: update ? [{ phone: 'test', attendance_started_at: attendanceStartedAt }] : ['whatsapp_order_requests','whatsapp_flows','whatsapp_flow_runs'].includes(table) ? [] : messages }).then(resolve);
        },
      };
      return q;
    },
    rpc: async (name: string) => {
      if (name === 'wa_claim_job') { const data = claim; claim = []; return { data, error: null }; }
      requests.push(name);
      return { data: name === 'wa_confirm_request' ? 'request-1' : 'order-1', error: null };
    },
  };
  return {
    queued, requests, cancelledAutomaticJobs, revivedJobs, draft: () => draft, paused: () => paused,
    seedAttendance(at: string) { attendanceStartedAt = at; },
    appendPromotionInvitation() { const opening = outbound.find(m => m.body === FIRST_CONTACT_MESSAGE); if (opening) opening.body += `\n\n${PROMOTION_INVITATION}`; },
    seedDraft(value: unknown) { draft = conversationDraftSchema.parse(value); version += 1; },
    pauseForConfirmedOrder(at: string) { paused = true; pauseReason = 'order_confirmed'; confirmedAt = at; },
    pauseForCatalogOrder() { paused = true; pauseReason = null; confirmedAt = null; },
    finish() { finished = true; paused = true; },
    async receive(text: string, time: string, id: string, kind = 'text', day = '2026-11-16') {
      vi.setSystemTime(new Date(`${day}T${time}:00-03:00`));
      inbound = { body: text, wa_message_id: id, direction: 'in', kind, created_at: new Date().toISOString() };
      if (finished) { finished = false; paused = false; pauseReason = null; confirmedAt = null; attendanceStartedAt = null; draft = conversationDraftSchema.parse({}); }
      if (newAttendance && !attendanceStartedAt) attendanceStartedAt = inbound.created_at;
      claim = [{ id, phone: 'test', kind: 'interpret', dedup_key: `interpret:${id}`, payload: { inboundId: id, automatic: true } }];
      const before = queued.length;
      await processJobs(db as unknown as Parameters<typeof processJobs>[0], 1);
      // The old fixture treated queueing as delivery. Emulate a positive provider ack
      // explicitly; circuit-paused dispatch does not acknowledge.
      for (const job of queued.slice(before)) if (job.payload.text && !circuitPaused && autoAck) {
        outbound.push({ body: job.payload.text, created_at: new Date().toISOString() });
        if (job.payload.summaryVersion===version) {
          draft={...draft,summarySent:true,quotedTotal:job.payload.summaryTotal??0};
        }
      }
    },
  };
}

afterEach(() => { vi.useRealTimers(); vi.clearAllMocks(); });
describe('marmitas: atendimento por regras', () => {
  it('sábado à noite envia o encerramento normal, sem aviso de descanso', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, true);
    await flow.receive('Boa noite', '22:15', 'saturday-night-closed', 'text', '2026-12-19');
    expect(flow.queued).toHaveLength(1);
    expect(flow.queued[0]?.payload.text).toBe(STOCK_EXHAUSTED_MESSAGE);
    expect(flow.requests).toEqual([]);
  });
  it.each(['2026-12-18', '2026-12-19'])('estoque encerrado envia aviso de descanso uma única vez em %s', async day => {
    vi.useFakeTimers();
    const flow = attendance(null, true);
    await flow.receive('Bom dia', '10:31', 'sabbath-1', 'text', day);
    expect(flow.queued).toHaveLength(1);
    expect(flow.queued[0]?.payload.text).toBe(SABBATH_STOCK_EXHAUSTED_MESSAGE);
    await flow.receive('Quero uma marmita', '10:32', 'sabbath-2', 'text', day);
    expect(flow.queued).toHaveLength(1);
    expect(flow.requests).toEqual([]);
  });
  it('continua o pedido sem repetir a abertura que já incluiu o convite de promoções', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Olá', '10:00', 'opening-with-consent');
    flow.appendPromotionInvitation();
    await flow.receive('Prefiro pedir por aqui', '10:01', 'continue-with-consent');
    expect(flow.queued.filter(job => job.dedup_key.startsWith('first-contact:'))).toHaveLength(1);
    expect(flow.queued.at(-1)?.dedup_key).toBe('reply:continue-with-consent');
    expect(flow.requests).toEqual([]);
  });
  it('com estoque esgotado, avisa quem chamar uma única vez sem iniciar pedido', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, true);
    await flow.receive('Bom dia', '11:00', 'sold-out-1');
    expect(flow.queued).toHaveLength(1);
    expect(flow.queued[0]?.payload.text).toBe(STOCK_EXHAUSTED_MESSAGE);
    await flow.receive('Quero 2 marmitas, meu nome é Maria, Rua A, 12, bairro Centro, Pix', '11:01', 'sold-out-2');
    expect(flow.queued).toHaveLength(1);
    expect(flow.requests).toEqual([]);
    expect(generateResponse).not.toHaveBeenCalled();
  });

  it('08h: abertura única, guarda dados, resumo antes da confirmação e um único aceite', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Bom dia', '08:00', 'in-1');
    expect(flow.queued).toHaveLength(1);
    expect(flow.queued[0]?.payload.text).toBe(FIRST_CONTACT_MESSAGE);
    expect(flow.queued[0]?.dedup_key).toContain('first-contact:');
    await flow.receive('1', '08:01', 'in-2');
    expect(flow.draft().items).toEqual([{ productId: 'm', qty: 1, note: '' }]);
    await flow.receive('Meu nome é Maria, Rua A, 12, bairro Centro, Pix', '08:02', 'in-3');
    expect(flow.draft().summarySent).toBe(true);
    expect(flow.draft().quotedTotal).toBe(19.9);
    expect(flow.requests).toEqual([]);
    await flow.receive('Sim', '08:03', 'in-4');
    expect(flow.requests).toEqual(['wa_confirm_request']);
    expect(generateResponse).not.toHaveBeenCalled();
  });
  it('não confirma pedido enquanto seu resumo está somente enfileirado', async () => {
    vi.useFakeTimers();
    const flow=attendance(null,false,false,false,false);
    await flow.receive('Quero 1 marmita, meu nome é Maria, Rua A, 12, bairro Centro, Pix','11:00','not-accepted');
    expect(flow.queued.at(-1)?.payload.summaryVersion).toBe(1);
    expect(flow.draft().summarySent).toBe(false);
    await flow.receive('Sim','11:01','premature-confirm');
    expect(flow.requests).not.toContain('wa_confirm_request');
  });
  it('monta o rascunho durante bloqueio de envio sem confirmar resumo não enviado', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, true);
    await flow.receive('Quero 1 marmita, meu nome é Maria, Rua A, 12, bairro Centro, Pix', '08:00', 'blocked-1');
    expect(flow.draft().items).toEqual([{ productId: 'm', qty: 1, note: '' }]);
    expect(flow.draft().summarySent).toBe(false);
    expect(flow.queued.at(-1)?.payload.summaryVersion).toBe(1);
    await flow.receive('Sim', '08:01', 'blocked-2');
    expect(flow.requests).not.toContain('wa_confirm_request');
  });

  it.each([{ text: '👍', kind: 'text' }, { text: '[imagem]', kind: 'image' }])('qualquer interação após o resumo confirma: $kind', async ({ text, kind }) => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Quero 1 marmita, meu nome é Maria, Rua A, 12, bairro Centro, Pix', '08:00', 'summary-1');
    expect(flow.draft().summarySent).toBe(true);
    expect(flow.requests).toEqual([]);
    await flow.receive(text, '08:01', 'interaction-1', kind);
    expect(flow.requests).toEqual(['wa_confirm_request']);
    expect(generateResponse).not.toHaveBeenCalled();
  });
  it('usa o perfil do WhatsApp no resumo quando o nome não foi informado', async () => {
    vi.useFakeTimers();
    const flow = attendance('Lurdes');
    await flow.receive('Quero 1 marmita, Rua do Comércio, 214, bairro Centauro, Pix', '11:00', 'profile-1');
    expect(flow.draft().customer).toBe('Lurdes');
    expect(flow.draft().summarySent).toBe(true);
    expect(flow.queued.at(-1)?.payload.text).toContain('Nome: Lurdes');
    expect(flow.queued.at(-1)?.payload.text).not.toContain('Ok Tbem');
  });
  it('preenche o perfil antes da coleta sem interpretar observação como nome', async () => {
    vi.useFakeTimers();
    const flow = attendance('Ana Elisa');
    flow.seedDraft({ items: [{ productId: 'm', qty: 1, note: '' }] });
    await flow.receive('Sem cebola', '11:00', 'profile-before-parse');
    expect(flow.draft().customer).toBe('Ana Elisa');
    expect(flow.queued.at(-1)?.payload.text).not.toMatch(/seu nome|o nome/);
    await flow.receive('Rua do Comércio, 214, bairro Centauro, Pix', '11:01', 'profile-summary');
    expect(flow.queued.at(-1)?.payload.text).toContain('Nome: Ana Elisa');
    expect(flow.draft().summarySent).toBe(true);
  });
  it('permite que o cliente corrija explicitamente o nome do perfil', async () => {
    vi.useFakeTimers();
    const flow = attendance('Ana Elisa');
    flow.seedDraft({ items: [{ productId: 'm', qty: 1, note: '' }] });
    await flow.receive('Meu nome é Maria Silva, Rua do Comércio, 214, bairro Centauro, Pix', '11:00', 'profile-correction');
    expect(flow.draft().customer).toBe('Maria Silva');
    expect(flow.queued.at(-1)?.payload.text).toContain('Nome: Maria Silva');
  });
  it('não transforma Ok Tbem em nome quando não há perfil válido', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Quero 1 marmita, Rua do Comércio, 214, bairro Centauro, Pix', '11:00', 'chat-1');
    await flow.receive('Ok Tbem', '11:01', 'chat-2');
    expect(flow.draft().customer).toBe('');
    expect(flow.draft().summarySent).toBe(false);
    expect(flow.requests).toEqual([]);
  });
  it('não repete a abertura na passagem das 10h', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Olá', '09:59', 'in-1');
    await flow.receive('Bom dia', '10:00', 'in-2');
    expect(flow.queued.filter(job => job.dedup_key.startsWith('first-contact:'))).toHaveLength(1);
    expect(flow.queued.filter(job => job.dedup_key.startsWith('campaign:'))).toHaveLength(0);
  });
  it('não repete a abertura nem o link ao receber outra saudação no mesmo atendimento', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Bom dia', '08:30', 'in-1');
    await flow.receive('Olá', '08:31', 'in-2');
    expect(flow.queued.filter(job => job.payload.text === FIRST_CONTACT_MESSAGE)).toHaveLength(1);
    expect(flow.requests).toEqual([]);
  });
  it('usa a mesma abertura única das 10h às 15h30', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Bom dia', '10:00', 'in-1');
    expect(flow.queued).toHaveLength(1);
    expect(flow.queued[0]?.payload.text).toBe(FIRST_CONTACT_MESSAGE);
    expect(generateResponse).not.toHaveBeenCalled();
  });
  it.each(['Oi bom dia', 'Olá, boa tarde', 'Bom dia, tudo bem'])('abre uma conversa antiga sem início ao receber "%s"', async text => {
    vi.useFakeTimers();
    const flow = attendance('dg😎😎');
    await flow.receive(text, '10:44', `legacy-greeting-${text}`);
    expect(flow.queued).toHaveLength(1);
    expect(flow.queued[0]?.payload.text).toBe(FIRST_CONTACT_MESSAGE);
    expect(flow.draft().customer).toBe('');
    expect(flow.requests).toEqual([]);
  });
  it('continua uma coleta antiga sem reiniciar a abertura e corrige a saudação salva como nome', async () => {
    vi.useFakeTimers();
    const flow = attendance('dg😎😎');
    flow.seedDraft({ customer: 'Oi Bom Dia', items: [{ productId: 'm', qty: 2, note: '' }] });
    await flow.receive('Duas marmitas', '10:45', 'legacy-in-progress');
    expect(flow.queued.filter(job => job.payload.text === FIRST_CONTACT_MESSAGE)).toHaveLength(0);
    expect(flow.draft().items).toEqual([{ productId: 'm', qty: 2, note: '' }]);
    expect(flow.draft().customer).toBe('dg😎😎');
    expect(flow.queued.at(-1)?.dedup_key).toBe('reply:legacy-in-progress');
  });
  it('reinicia a abertura somente quando um atendimento finalizado recebe nova mensagem', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Bom dia', '08:30', 'attendance-1');
    await flow.receive('Olá', '08:31', 'attendance-2');
    flow.finish();
    await flow.receive('Bom dia', '08:32', 'attendance-3');
    expect(flow.queued.filter(job => job.payload.text === FIRST_CONTACT_MESSAGE)).toHaveLength(2);
  });
  it.each([
    'Prefiro pedir por aqui',
    'Prefere por aqui',
    'Quero fazer meu pedido por aqui',
    'Pode ser por aqui mesmo',
  ])('ao escolher "%s", segue a coleta manual sem repetir a abertura', async text => {
    expect(prefersManualOrder(text)).toBe(true);
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Olá', '10:00', `manual-opening-${text}`);
    await flow.receive(text, '10:01', `manual-choice-${text}`);
    expect(flow.paused()).toBe(false);
    expect(flow.queued.filter(job => job.payload.text === FIRST_CONTACT_MESSAGE)).toHaveLength(1);
    expect(flow.queued.at(-1)?.dedup_key).toBe(`reply:manual-choice-${text}`);
    expect(flow.requests).toEqual([]);
  });
  it('após a abertura, usa os dados enviados na conversa para montar o resumo', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Olá', '10:00', 'manual-data-opening');
    await flow.receive('Prefiro por aqui. Quero 2 marmitas, meu nome é Maria, Rua A, 12, bairro Centro, Pix', '10:01', 'manual-data');
    expect(flow.draft().items).toEqual([{ productId: 'm', qty: 2, note: '' }]);
    expect(flow.draft().customer).toBe('Maria');
    expect(flow.draft().address.street).toBe('Rua A');
    expect(flow.draft().address.number).toBe('12');
    expect(flow.draft().address.neighborhood).toBe('Centro');
    expect(flow.draft().payment).toBe('Pix');
    expect(flow.draft().summarySent).toBe(true);
    expect(flow.queued.filter(job => job.payload.text === FIRST_CONTACT_MESSAGE)).toHaveLength(1);
    expect(flow.requests).toEqual([]);
  });
  it('não cria pedido de marmita às 15h30, mesmo com rascunho anterior', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Quero 2 marmitas, meu nome é Maria, Rua A, 12, bairro Centro, Pix', '15:29', 'in-1');
    expect(flow.draft().summarySent).toBe(true);
    await flow.receive('Sim', '15:30', 'in-2');
    expect(flow.requests).toEqual([]);
    expect(flow.draft().items[0]?.qty).toBe(2);
    expect(flow.queued.at(-1)?.payload.text).toBe(AFTERNOON_MESSAGES[1]);
  });
  it('à tarde envia horários e cardápio em sequência, sem repetir no mesmo período', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Boa tarde', '15:30', 'afternoon-1');
    expect(flow.queued.map(job => job.payload.text)).toEqual([...AFTERNOON_MESSAGES]);
    expect(flow.queued.map(job => job.dedup_key)).toEqual([
      'campaign:2026-11-16T18:30:00.000Z:afternoon:0:test',
      'campaign:2026-11-16T18:30:00.000Z:afternoon:1:test',
    ]);
    await flow.receive('Olá', '15:31', 'afternoon-2');
    expect(flow.queued).toHaveLength(2);
    expect(flow.requests).toEqual([]);
    expect(generateResponse).not.toHaveBeenCalled();
  });
  it('responde à noite quem voltou a chamar com um atendimento antigo nunca encerrado', async () => {
    vi.useFakeTimers();
    const returning = attendance('Martins');
    returning.seedAttendance('2026-11-10T14:01:10+00:00');
    await returning.receive('Boa noite', '20:53', 'stale-night');
    const startedAt = new Date('2026-11-16T20:53:00-03:00').toISOString();
    expect(returning.queued).toHaveLength(1);
    expect(returning.queued[0]?.dedup_key).toBe(`night-opening:${startedAt}:test`);
    expect(returning.queued[0]?.payload.text).toBe(NIGHT_MENU_MESSAGE);
    expect(returning.paused()).toBe(false);
  });
  it('reagenda a abertura da noite descartada quando o cliente escreve de novo', async () => {
    vi.useFakeTimers();
    const again = attendance(null, false, false, true);
    await again.receive('Boa noite', '20:59', 'night-retry');
    expect(again.revivedJobs).toHaveLength(1);
    expect(again.revivedJobs[0]?.['payload']).toMatchObject({ text: NIGHT_MENU_MESSAGE, inboundId: 'night-retry', automatic: true });
  });
  it('apresenta a noite a partir das 17h, envia o cardápio após 18h e encerra às 23h30', async () => {
    vi.useFakeTimers();
    const night = attendance(null, false, false, true);
    await night.receive('Olá', '17:00', 'night-1');
    expect(night.queued[0]?.payload.text).toBe(NIGHT_MESSAGE);
    expect(night.queued[0]?.payload.text).not.toBe(FIRST_CONTACT_MESSAGE);
    const afterPreparationStarts = attendance(null, false, false, true);
    await afterPreparationStarts.receive('Boa noite', '18:00', 'night-after-18');
    expect(afterPreparationStarts.queued[0]?.payload.text).toBe(NIGHT_MENU_MESSAGE);
    expect(afterPreparationStarts.queued[0]?.payload.text).toContain('https://ultraconnectbrasa.com.br/cardapio');
    const hoursAfter18 = attendance();
    await hoursAfter18.receive('Que horas começa o preparo?', '19:22', 'night-hours-after-18');
    expect(hoursAfter18.queued[0]?.payload.text).toContain('https://ultraconnectbrasa.com.br/cardapio');
    expect(hoursAfter18.queued[0]?.payload.text).not.toContain('17:00');
    const closed = attendance();
    await closed.receive('Olá', '23:30', 'closed-1');
    expect(closed.queued[0]?.payload.text).toBe(CLOSING_MESSAGE);
  });
  it('transfere para atendente sem gerar resposta por IA ou pedido', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Quero falar com um atendente', '11:00', 'human-1');
    expect(flow.queued.some(j => j.payload.text === HANDOFF_MESSAGE)).toBe(false);
    expect(flow.requests).toEqual([]);
    expect(generateResponse).not.toHaveBeenCalled();
  });
  it.each(['Qual é o prazo de entrega?', 'Qual o valor?', 'Me manda o cardápio', 'Aceita Pix?', 'Quero pedir'])('estoque encerrado tem prioridade: %s', async question => {
    vi.useFakeTimers();
    const flow=attendance(null,true);
    await flow.receive(question,'13:36','closed-stock-1');
    await flow.receive(question,'13:43','closed-stock-2');
    expect(flow.queued.map(j=>j.payload.text)).toEqual([STOCK_EXHAUSTED_MESSAGE]);
    expect(flow.requests).toEqual([]);
  });
  it('responde o prazo antes de continuar o atendimento', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Qual é o prazo de entrega?', '11:00', 'faq-1');
    expect(flow.queued).toHaveLength(2);
    expect(flow.queued[0]?.payload.text).toBe('Nosso prazo de entrega é de 30 a 45 minutos. 😊\n\n🛵 **PROMOÇÃO: FRETE GRÁTIS para qualquer bairro de Eunápolis!**\n\nVamos confirmar seu pedido?');
    expect(flow.queued[0]?.payload.text).not.toContain('Não tenho um prazo');
    expect(flow.queued[1]?.payload.text).toContain('https://ultraconnectbrasa.com.br/marmita-do-dia');
  });
  it.each(['valor', 'preço', 'quanto custa', 'quanto é', 'qual o valor', 'qual o preço', 'quanto tá a marmita', 'quanto fica com a entrega'])('responde preço no primeiro contato "%s" sem repetir a abertura', async text => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive(text, '11:00', 'price-1');
    expect(flow.queued.map(job => job.payload.text)).toEqual(['Nossa marmita com churrasco está saindo por apenas *R$ 19,90, com ENTREGA GRÁTIS para qualquer bairro de Eunápolis!* 😍\n\nQuantas marmitas vamos preparar para você?']);
    expect(flow.requests).toEqual([]);
  });
  it('não divulga quando não compreende e transfere pedidos humanos também à noite', async () => {
    vi.useFakeTimers();
    const unknown = attendance();
    await unknown.receive('Xyzz desconhecido', '08:30', 'unknown-1');
    expect(unknown.queued.some(j => j.payload.text === HANDOFF_MESSAGE)).toBe(false);
    expect(unknown.queued.some(job => job.dedup_key.startsWith('campaign:'))).toBe(false);
    const humanAtNight = attendance();
    await humanAtNight.receive('Quero falar com um atendente', '17:00', 'human-night-1');
    expect(humanAtNight.queued.some(j => j.payload.text === HANDOFF_MESSAGE)).toBe(false);
    expect(humanAtNight.queued[0]?.payload.text).not.toBe(NIGHT_MESSAGE);
  });
  it('não responde localização com a loja fechada (23:30)', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Onde vocês ficam?', '23:30', 'store-location-closed');
    expect(flow.queued.some(q => q.payload.text === STORE_LOCATION_MESSAGE)).toBe(false);
  });
  it.each(['08:30', '15:30', '18:00'])('responde endereço com texto e pino nativo às %s, sem iniciar pedido', async time => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Onde vocês ficam?', time, `store-location-${time}`);
    expect(flow.queued).toHaveLength(2);
    expect(flow.queued[0]?.payload.text).toBe(STORE_LOCATION_MESSAGE);
    expect(flow.queued[1]?.payload.text).toBe(STORE_LOCATION_MAPS_MESSAGE);
    expect(flow.queued[1]?.payload.location).toEqual(STORE_LOCATION);
    expect(flow.requests).toEqual([]);
    expect(flow.draft().items).toEqual([]);
  });
  it('responde como chegar mesmo com estoque esgotado e não repete no mesmo atendimento', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, true);
    await flow.receive('Me manda a localização', '11:00', 'store-location-stock-1');
    await flow.receive('Qual o endereço?', '11:01', 'store-location-stock-2');
    expect(flow.queued).toHaveLength(2);
    expect(flow.queued[0]?.payload.text).toBe(STORE_LOCATION_MESSAGE);
    expect(flow.requests).toEqual([]);
  });
  it('depois do prazo envia o cardápio e não repete nenhum dos dois no mesmo atendimento', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Qual o prazo para entrega?', '11:00', 'delivery-time-1');
    expect(flow.queued).toHaveLength(2);
    expect(flow.queued[0]?.payload.text).toBe(DELIVERY_TIME_MESSAGE);
    expect(flow.queued[1]?.payload.text).toBe(FIRST_CONTACT_MESSAGE);
    expect(Date.parse(flow.queued[1]?.next_attempt_at ?? '')).toBeGreaterThan(Date.parse(flow.queued[0]?.next_attempt_at ?? ''));
    await flow.receive('E demora muito?', '11:01', 'delivery-time-2');
    expect(flow.queued).toHaveLength(2);
    expect(flow.requests).toEqual([]);
    expect(flow.draft().items).toEqual([]);
  });
  it('não repete o cardápio depois do prazo quando ele já foi enviado no período', async () => {
    vi.useFakeTimers();
    const flow = attendance(null, false, false, true);
    await flow.receive('Bom dia', '11:00', 'menu-seen-1');
    expect(flow.queued[0]?.payload.text).toBe(FIRST_CONTACT_MESSAGE);
    await flow.receive('Qual o prazo?', '11:01', 'menu-seen-2');
    expect(flow.queued).toHaveLength(2);
    expect(flow.queued[1]?.payload.text).toBe(DELIVERY_TIME_MESSAGE);
  });
  it('responde a possibilidade de retirada sem transformar a pergunta em pedido', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    await flow.receive('Posso retirar meu pedido?', '11:00', 'store-pickup-question');
    expect(flow.queued).toHaveLength(2);
    expect(flow.draft().type).toBeNull();
    expect(flow.requests).toEqual([]);
  });
  it('identifica o pedido do cardápio, cancela lembretes e não responde nem a novas mensagens', async () => {
    vi.useFakeTimers();
    const flow = attendance('Maria');
    await flow.receive('*Pedido C1042* — Marmita do Dia · Cardápio público\nCliente: Maria\n1x Marmita completa\nPagamento: Pix', '11:00', 'catalog-awaiting-acceptance');
    expect(flow.queued).toHaveLength(0);
    expect(flow.requests).toEqual([]);
    expect(flow.paused()).toBe(true);
    expect(flow.cancelledAutomaticJobs).toHaveLength(1);
    await flow.receive('Quero fazer outro pedido', '11:01', 'catalog-after-order');
    expect(flow.queued).toHaveLength(0);
    expect(flow.requests).toEqual([]);
    expect(flow.paused()).toBe(true);
  });
  it('depois da confirmação, não responde dúvidas nem agradecimentos do pedido anterior', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    flow.pauseForConfirmedOrder('2026-11-16T13:00:00.000Z');
    await flow.receive('Obrigada! Qual é o prazo de entrega?', '11:00', 'confirmed-followup-1');
    expect(flow.queued).toHaveLength(0);
    expect(flow.paused()).toBe(true);
    expect(flow.requests).toEqual([]);
  });
  it('depois da confirmação, uma saudação no mesmo período não reinicia o robô', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    flow.pauseForConfirmedOrder('2026-11-16T13:00:00.000Z');
    await flow.receive('Bom dia', '11:00', 'confirmed-greeting-1');
    expect(flow.queued).toHaveLength(0);
    expect(flow.paused()).toBe(true);
  });
  it('depois do pedido, nem mesmo outra intenção de compra religa o robô no mesmo atendimento', async () => {
    vi.useFakeTimers();
    const flow = attendance();
    flow.pauseForConfirmedOrder('2026-11-16T13:00:00.000Z');
    await flow.receive('Quero fazer outro pedido', '11:05', 'confirmed-new-order-1');
    expect(flow.paused()).toBe(true);
    expect(flow.queued).toHaveLength(0);
    expect(flow.requests).toEqual([]);
  });
});

import { isCatalogOrderMessage } from '@/lib/whatsapp-rulebot';
describe('mensagem do cardápio digital', () => {
  it('reconhece o pedido enviado pelo cardápio para o robô não montar outro', () => {
    expect(isCatalogOrderMessage('*Pedido C1046* — Marmita do Dia · Cardápio público\nCliente: Celso')).toBe(true);
    expect(isCatalogOrderMessage('*Pedido C1497* — Catálogo digital\nCliente: Elza Alves Costa')).toBe(true);
    expect(isCatalogOrderMessage('Quero 2 marmitas na Rua Viena 86')).toBe(false);
  });
});

