import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/whatsapp.server', () => ({ gateway: vi.fn(), sendText: vi.fn(), sendTyping: vi.fn() }));
import { gateway } from '@/lib/whatsapp.server';
import { sendMedia } from '@/lib/whatsapp-flows.server';

function fixture() {
  const writes: Record<string, unknown>[] = [];
  const db = {
    storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: 'https://example.test/private-media' }, error: null }) }) },
    from() {
      const query = {
        insert: (data: Record<string, unknown>) => { writes.push(data); return query; },
        update: (data: Record<string, unknown>) => { writes.push(data); return query; },
        select: () => query, eq: () => query, in: () => query,
        single: async () => ({ data: { id: 'outbound-1' }, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve),
      };
      return query;
    },
    rpc: vi.fn(async () => ({ data: null, error: null })),
  };
  return { db: db as unknown as Parameters<typeof sendMedia>[0], writes };
}

beforeEach(() => { vi.clearAllMocks(); vi.mocked(gateway).mockResolvedValue({ messages: [{ id: 'wamid.voice' }] }); });
describe('Mensagens de voz oficiais dos fluxos e avisos', () => {
  it.each(['auto', 'pdv'])('envia OGG como voz e preserva registro e reconciliação (%s)', async source => {
    const { db, writes } = fixture();
    await expect(sendMedia(db, '5573000000000', { kind: 'audio', path: 'flows/abc.ogg', text: '', delay: 0, typing: 0 }, 'job-1', null, source)).resolves.toBe('wamid.voice');
    expect(gateway).toHaveBeenCalledWith('/messages', { method: 'POST', body: { messaging_product: 'whatsapp', to: '5573000000000', type: 'audio', audio: { link: 'https://example.test/private-media', voice: true } } });
    expect(writes).toContainEqual(expect.objectContaining({ source, kind: 'audio', status: 'sending' }));
    expect(writes).toContainEqual({ wa_message_id: 'wamid.voice', status: 'accepted' });
    expect(db.rpc).toHaveBeenCalledWith('wa_reconcile', { _id: 'wamid.voice' });
  });
  it.each(['mp3', 'm4a'])('preserva %s como áudio comum, sem flag incompatível', async extension => {
    const { db } = fixture();
    await sendMedia(db, '5573000000000', { kind: 'audio', path: `flows/abc.${extension}`, text: '', delay: 0, typing: 0 }, 'job-1', null);
    expect(gateway).toHaveBeenCalledWith('/messages', expect.objectContaining({ body: expect.objectContaining({ audio: { link: 'https://example.test/private-media' } }) }));
  });
  it('não altera a legenda ou o tipo de uma imagem', async () => {
    const { db } = fixture();
    await sendMedia(db, '5573000000000', { kind: 'image', path: 'flows/abc.jpg', text: 'Aviso', delay: 0, typing: 0 }, 'job-1', null);
    expect(gateway).toHaveBeenCalledWith('/messages', expect.objectContaining({ body: expect.objectContaining({ type: 'image', image: { link: 'https://example.test/private-media', caption: 'Aviso' } }) }));
  });
  it('mantém envio aceito mas não reconciliado como desconhecido, sem repetir', async () => {
    const { db, writes } = fixture();
    vi.mocked(db.rpc).mockResolvedValueOnce({ data: [], error: { message: 'Falha de gravação' } } as never);
    await expect(sendMedia(db, '5573000000000', { kind: 'audio', path: 'flows/abc.ogg', text: '', delay: 0, typing: 0 }, 'job-1', null)).rejects.toThrow('Falha de gravação');
    expect(writes).toContainEqual({ status: 'unknown', error: 'Falha de gravação' });
    expect(gateway).toHaveBeenCalledTimes(1);
  });
});