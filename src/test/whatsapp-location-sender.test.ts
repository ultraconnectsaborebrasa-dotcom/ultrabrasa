import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendLocation, shouldUseLocationFallback, sendTyping } from '@/lib/whatsapp.server';
import { STORE_LOCATION, STORE_LOCATION_MAPS_MESSAGE, STORE_LOCATION_MAPS_URL } from '@/lib/whatsapp-rulebot';

type Row = Record<string, unknown>;
function mockDatabase(reconcileError = false) {
  const inserts: Row[] = [];
  const updates: Row[] = [];
  const db = {
    from(table: string) {
      const q = {
        select: () => q,
        eq: () => q,
        in: () => q,
        insert: (row: Row) => { inserts.push(row); return q; },
        update: (row: Row) => { updates.push(row); return q; },
        upsert: async () => ({ data: null, error: null }),
        maybeSingle: async () => ({ data: { unread: 0, name: 'Cliente' }, error: null }),
        single: async () => table === 'whatsapp_settings'
          ? { data: { account_state: 'ok' }, error: null }
          : table === 'whatsapp_conversations'
            ? { data: { last_inbound_at: new Date().toISOString() }, error: null }
            : { data: { id: 'outbound-1' }, error: null },
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve),
      };
      return q;
    },
    rpc: async () => ({ data: null, error: reconcileError ? {message:'temporariamente indisponível'} : null }),
  };
  return { db: db as unknown as Parameters<typeof sendLocation>[0], inserts, updates };
}

const success = (id: string) => new Response(JSON.stringify({ messages: [{ id }] }), { status: 200 });

beforeEach(() => {
  vi.stubEnv('LOVABLE_API_KEY', 'test-key');
  vi.stubEnv('WHATSAPP_API_KEY', 'test-connection');
  vi.stubGlobal('fetch', vi.fn());
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('localização nativa da loja', () => {
  it('envia as coordenadas e o endereço no formato location do WhatsApp', async () => {
    vi.mocked(fetch).mockResolvedValue(success('wamid.location'));
    const { db, inserts } = mockDatabase();
    await expect(sendLocation(db, '5573999999999', STORE_LOCATION, { fallbackText: STORE_LOCATION_MAPS_MESSAGE, source: 'auto', replyTo: 'job-1' })).resolves.toBe('wamid.location');
    expect(fetch).toHaveBeenCalledTimes(1);
    const init = vi.mocked(fetch).mock.calls[0]?.[1];
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({ type: 'location', location: { latitude: -16.35, longitude: -39.5746, name: 'Ultrabrasa' } });
    expect(inserts[0]).toMatchObject({ kind: 'location', status: 'sending' });
  });

  it('usa o link do Maps somente quando o formato nativo é recusado', async () => {
    vi.mocked(fetch)
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: '(#100) Invalid parameter: location' } }), { status: 400 }))
      .mockResolvedValueOnce(success('wamid.maps'));
    const { db, updates } = mockDatabase();
    await expect(sendLocation(db, '5573999999999', STORE_LOCATION, { fallbackText: STORE_LOCATION_MAPS_MESSAGE })).resolves.toBe('wamid.maps');
    expect(fetch).toHaveBeenCalledTimes(2);
    const fallbackInit = vi.mocked(fetch).mock.calls[1]?.[1];
    const body = JSON.parse(String(fallbackInit?.body));
    expect(body.type).toBe('text');
    expect(body.text.body).toContain(STORE_LOCATION_MAPS_URL);
    expect(updates).toContainEqual({ kind: 'text', body: STORE_LOCATION_MAPS_MESSAGE });
  });

  it('registra HTTP 503 como desconhecido, sem fallback nem reenvio', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('no healthy upstream', {status:503}));
    const {db,updates}=mockDatabase();
    await expect(sendLocation(db,'5573999999999',STORE_LOCATION,{fallbackText:STORE_LOCATION_MAPS_MESSAGE})).rejects.toThrow('WhatsApp [503]');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(updates).toContainEqual(expect.objectContaining({status:'unknown'}));
  });
  it('não repete o envio em erro de permissão ou em falha ambígua', async () => {
    expect(shouldUseLocationFallback(new Error('WhatsApp [403]: permission denied'))).toBe(false);
    expect(shouldUseLocationFallback(new Error('NetworkError'))).toBe(false);
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ error: { message: 'permission denied' } }), { status: 403 }));
    const { db } = mockDatabase();
    await expect(sendLocation(db, '5573999999999', STORE_LOCATION, { fallbackText: STORE_LOCATION_MAPS_MESSAGE })).rejects.toThrow('WhatsApp [403]');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('proteção contra interrupções do gateway', () => {
  it('não rebaixa um aceite persistido quando a conciliação local falha', async () => {
    vi.mocked(fetch).mockResolvedValue(success('wamid.accepted'));
    const {db,updates}=mockDatabase(true);
    await expect(sendLocation(db,'5573999999999',STORE_LOCATION,{fallbackText:STORE_LOCATION_MAPS_MESSAGE})).resolves.toBe('wamid.accepted');
    expect(updates).toContainEqual({wa_message_id:'wamid.accepted',status:'accepted'});
    expect(updates.some(row=>row['status']==='unknown')).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('limita o indicador cosmético e não consulta quando não há identificador real', async () => {
    vi.useFakeTimers();
    await sendTyping('5573999999999','first-contact:invalid');
    expect(fetch).not.toHaveBeenCalled();
    vi.mocked(fetch).mockImplementation((_url,init)=>new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')))));
    const result=sendTyping('5573999999999','wamid.inbound');
    await vi.advanceTimersByTimeAsync(1200);
    await expect(result).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('limita o envio travado e mantém o resultado ambíguo sem fallback', async () => {
    vi.useFakeTimers();
    vi.mocked(fetch).mockImplementation((_url,init)=>new Promise((_resolve,reject)=>init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')))));
    const {db,updates}=mockDatabase();
    const result=sendLocation(db,'5573999999999',STORE_LOCATION,{fallbackText:STORE_LOCATION_MAPS_MESSAGE});
    const failure=expect(result).rejects.toThrow('tempo limite excedido');
    await vi.advanceTimersByTimeAsync(12000);
    await failure;
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(updates).toContainEqual(expect.objectContaining({status:'unknown'}));
  });
});
