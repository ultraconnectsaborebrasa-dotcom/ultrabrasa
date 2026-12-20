import { afterEach, describe, expect, it, vi } from 'vitest';
import { personalizeRobotMessage, robotFirstName, robotMessageTemplate } from '@/lib/whatsapp-personalization';
import { nativeFlows } from '@/lib/whatsapp-native-flows';
import { ORDER_CONFIRMED_MESSAGE } from '@/lib/whatsapp-confirmation';
import { SERVICE_RETURN_MESSAGE } from '@/lib/whatsapp-service-return';
import { sendText } from '@/lib/whatsapp.server';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Primeiro nome em todas as mensagens do robô', () => {
  it.each(['Ana Elisa', 'José Silva ❤️', 'Andressa Souza'])('usa apenas o primeiro nome válido: %s', name => {
    expect(robotFirstName(name)).toBe(name.split(' ')[0]);
    expect(personalizeRobotMessage('Olá! Tudo bem?', name)).toBe(`Olá, ${name.split(' ')[0]}! Tudo bem?`);
  });
  it.each([null, '', 'ok tbem', 'Cliente', 'Cliente novo', 'Sem nome', '5573999999999', '❤️'])('omite identidade inválida: %s', name => {
    expect(robotFirstName(name)).toBe('');
    expect(personalizeRobotMessage('Olá, {{primeiro_nome}}! Tudo bem?', name)).toBe('Olá! Tudo bem?');
    expect(personalizeRobotMessage('{{primeiro_nome}}, conseguiu escolher?', name)).toBe('Conseguiu escolher?');
    expect(personalizeRobotMessage('Nosso prazo é de 30 a 45 minutos.', name)).toBe('Nosso prazo é de 30 a 45 minutos.');
  });
  it.each([...nativeFlows.map(f => f.text), ORDER_CONFIRMED_MESSAGE, SERVICE_RETURN_MESSAGE])('personaliza textos nativos sem deixar marcador: %s', text => {
    expect(robotMessageTemplate(text)).toContain('{{primeiro_nome}}');
    const result = personalizeRobotMessage(text, 'Ana Elisa');
    expect(result).toContain('Ana');
    expect(result).not.toContain('Elisa');
    expect(result).not.toContain('{{');
    expect(personalizeRobotMessage(result, 'Ana Elisa')).toBe(result);
  });
  it('não muda texto manual sem marcador, mas resolve marcador explícito', () => {
    expect(personalizeRobotMessage('Olá! Tudo bem?', 'Ana Elisa', false)).toBe('Olá! Tudo bem?');
    expect(personalizeRobotMessage('Olá, {{primeiro_nome}}!', 'Ana Elisa', false)).toBe('Olá, Ana!');
  });

  it.each([
    { name: 'Ana Elisa', source: 'auto', expected: 'Olá, Ana! Tudo bem?' },
    { name: 'Cliente', source: 'auto', expected: 'Olá! Tudo bem?' },
    { name: 'Ana Elisa', source: 'pdv', expected: 'Olá, Ana! Tudo bem?' },
  ])('envia e registra exatamente o texto resolvido: $source/$name', async ({ name, source, expected }) => {
    vi.stubEnv('LOVABLE_API_KEY', 'test-key'); vi.stubEnv('WHATSAPP_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ messages: [{ id: 'wamid.test' }] }))));
    const inserts: Record<string, unknown>[] = [];
    const db = {
      from(table: string) {
        const q = {
          select: () => q, eq: () => q, update: () => q,
          insert: (row: Record<string, unknown>) => { inserts.push(row); return q; },
          upsert: async () => ({ error: null }),
          maybeSingle: async () => ({ data: { unread: 0, name }, error: null }),
          single: async () => ({ data: table === 'whatsapp_settings' ? { account_state: 'ok' } : table === 'whatsapp_conversations' ? { name, last_inbound_at: new Date().toISOString() } : { id: 'message' }, error: null }),
          then: (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve),
        }; return q;
      }, rpc: async () => ({ error: null }),
    };
    await sendText(db as unknown as Parameters<typeof sendText>[0], '5573999999999', 'Olá! Tudo bem?', { source, replyTo: 'job' });
    expect(inserts[0]?.['body']).toBe(expected);
    const request = JSON.parse(String(vi.mocked(fetch).mock.calls[0]?.[1]?.body));
    expect(request.text.body).toBe(expected);
  });
});