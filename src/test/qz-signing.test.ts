import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash, createPublicKey, createVerify, webcrypto, X509Certificate } from 'node:crypto';
import { QZ_CERTIFICATE_SPKI_SHA256 } from '@/lib/qz-certificate';
import { importQzSigningKey, privateKeyToPkcs8, qzSigningKeyFingerprint, signQzPrintPayload } from '@/lib/qz-signing.server';

const mocks = vi.hoisted(() => ({ status: vi.fn(), sign: vi.fn() }));
vi.mock('@/lib/qz-signing.functions', () => ({ qzSigningStatus: mocks.status, signQzPrintRequest: mocks.sign }));
vi.mock('@/lib/qz-certificate', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/qz-certificate')>(),
  QZ_DIGITAL_CERTIFICATE: 'FAKE-CERT',
}));

beforeEach(() => {
  // jsdom has no Web Crypto; the server helpers run on Node's implementation.
  Object.defineProperty(globalThis, 'crypto', { value: webcrypto, configurable: true });
  vi.resetModules();
  vi.clearAllMocks();
});

afterEach(() => {
  delete (window as { qz?: unknown }).qz;
});

async function rsaKeyPair() {
  const pair = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pkcs8 = new Uint8Array(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey));
  const body = Buffer.from(pkcs8).toString('base64');
  const wrapped = `-----BEGIN PRIVATE KEY-----\n${body.match(/.{1,64}/g)?.join('\n') ?? body}\n-----END PRIVATE KEY-----\n`;
  // The secure storage keeps the value as a single line, without any newline.
  const singleLine = `-----BEGIN PRIVATE KEY-----${body}-----END PRIVATE KEY-----`;
  return { pair, wrapped, singleLine, publicPem: createPublicKey({ key: wrapped, format: 'pem' }).export({ type: 'spki', format: 'pem' }).toString() };
}

describe('certificação do QZ Tray', () => {
  it('o certificado embutido bate com a impressão digital exigida pelo servidor', async () => {
    const { QZ_DIGITAL_CERTIFICATE: shipped } = await vi.importActual<typeof import('@/lib/qz-certificate')>('@/lib/qz-certificate');
    const spki = new X509Certificate(shipped).publicKey.export({ type: 'spki', format: 'der' });
    expect(createHash('sha256').update(spki).digest('hex')).toBe(QZ_CERTIFICATE_SPKI_SHA256);
  });

  it('aceita a chave salva sem quebras de linha e devolve a mesma impressão digital', async () => {
    const { wrapped, singleLine } = await rsaKeyPair();
    expect(await qzSigningKeyFingerprint(singleLine)).toBe(await qzSigningKeyFingerprint(wrapped));
  });

  it('a assinatura confere com a chave pública e cobre exatamente o pedido do QZ', async () => {
    const { wrapped, singleLine, publicPem } = await rsaKeyPair();
    const request = '{"type":"print","data":"<html>cupom</html>","signature":""}';
    const signature = await signQzPrintPayload(singleLine, request);
    const verifier = createVerify('sha256');
    verifier.update(request, 'utf8');
    expect(verifier.verify(publicPem, Buffer.from(signature, 'base64'))).toBe(true);
  });

  it('uma chave diferente da do certificado nunca é aceita', async () => {
    const { singleLine } = await rsaKeyPair();
    expect(await qzSigningKeyFingerprint(singleLine)).not.toBe(QZ_CERTIFICATE_SPKI_SHA256);
  });

  it('recusa um texto que não é chave privada', async () => {
    await expect(importQzSigningKey('isso não é uma chave')).rejects.toThrow(/PEM/);
    expect(() => privateKeyToPkcs8('isso não é uma chave')).toThrow(/PEM/);
  });
});

function fakeQz() {
  const security = { setCertificatePromise: vi.fn(), setSignatureAlgorithm: vi.fn(), setSignaturePromise: vi.fn() };
  const qz = {
    security,
    websocket: { connect: vi.fn(async () => {}), disconnect: vi.fn(async () => {}), isActive: () => false },
    printers: { find: vi.fn(async () => []) },
    configs: { create: vi.fn((name: string) => ({ name })) },
    print: vi.fn(async () => {}),
  };
  return { qz, security };
}

function firstArgument(mock: { mock: { calls: unknown[][] } }): unknown {
  const call = mock.mock.calls[0];
  if (!call) throw new Error('o QZ Tray não recebeu a chamada esperada');
  return call[0];
}

async function connectWithStubbedBackend(qz: unknown) {
  (window as { qz?: unknown }).qz = qz;
  const module = await import('@/services/qzPrinter');
  await module.connectQz();
  return module;
}

describe('impressão certificada no navegador', () => {
  it('entrega o certificado e a assinatura do servidor ao QZ Tray', async () => {
    mocks.status.mockResolvedValue({ available: true });
    mocks.sign.mockResolvedValue({ signature: 'ASSINATURA-DO-SERVIDOR' });
    const { qz, security } = fakeQz();
    const module = await connectWithStubbedBackend(qz);

    expect(qz.websocket.connect).toHaveBeenCalled();
    expect(security.setSignatureAlgorithm).toHaveBeenCalledWith('SHA256');
    expect(module.qzSecurityMode()).toBe('verified');

    const certificateCallback = firstArgument(security.setCertificatePromise) as (resolve: (value: string) => void, reject: (error: unknown) => void) => void;
    const certificate = await new Promise<string>((resolve, reject) => certificateCallback(resolve, reject));
    expect(certificate).toBe('FAKE-CERT');

    const request = '{"request":"cupom"}';
    const signatureCallback = firstArgument(security.setSignaturePromise) as (toSign: string) => (resolve: (value: string) => void, reject: (error: unknown) => void) => void;
    const resolver = signatureCallback(request);
    const signature = await new Promise<string>((resolve, reject) => resolver(resolve, reject));
    expect(signature).toBe('ASSINATURA-DO-SERVIDOR');
    expect(mocks.sign).toHaveBeenCalledWith({ data: { request } });
  });

  it('sem assinatura disponível continua pedindo autorização no QZ', async () => {
    mocks.status.mockResolvedValue({ available: false });
    const { qz, security } = fakeQz();
    const module = await connectWithStubbedBackend(qz);

    expect(qz.websocket.connect).toHaveBeenCalled();
    expect(security.setSignaturePromise).not.toHaveBeenCalled();
    expect(security.setCertificatePromise).not.toHaveBeenCalled();
    expect(module.qzSecurityMode()).toBe('anonymous');
  });

  it('falha do servidor de assinatura não trava a impressão', async () => {
    mocks.status.mockRejectedValue(new Error('sem sessão'));
    const { qz, security } = fakeQz();
    const module = await connectWithStubbedBackend(qz);
    expect(security.setSignaturePromise).not.toHaveBeenCalled();
    expect(module.qzSecurityMode()).toBe('unknown');
  });

  it('a tela consegue perguntar a certificação antes da primeira impressão', async () => {
    mocks.status.mockResolvedValue({ available: true });
    const module = await import('@/services/qzPrinter');
    expect(await module.refreshQzSecurity()).toBe('verified');
    expect(mocks.status).toHaveBeenCalledTimes(1);
  });

  it('recupera a assinatura ao reconectar após indisponibilidade temporária', async () => {
    mocks.status.mockResolvedValueOnce({ available: false }).mockResolvedValue({ available: true });
    const { qz, security } = fakeQz();
    const module = await connectWithStubbedBackend(qz);
    expect(security.setSignaturePromise).not.toHaveBeenCalled();
    await module.connectQz();
    expect(security.setSignatureAlgorithm).toHaveBeenCalledWith('SHA256');
    expect(security.setSignaturePromise).toHaveBeenCalledTimes(1);
    expect(module.qzSecurityMode()).toBe('verified');
  });
});
