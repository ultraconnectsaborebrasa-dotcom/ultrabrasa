// Server-only: signs QZ Tray print requests with the private key kept in the
// project's secure storage. Uses Web Crypto so it also runs on the edge runtime.

const PRIVATE_KEY_PEM = /-----BEGIN (?:RSA )?PRIVATE KEY-----([\s\S]*?)-----END (?:RSA )?PRIVATE KEY-----/;

function base64ToBytes(body: string): Uint8Array<ArrayBuffer> {
  const clean = body.replace(/\s+/g, '');
  if (!clean) throw new Error('A chave salva está vazia.');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function derLength(value: number): number[] {
  if (value < 0x80) return [value];
  const bytes: number[] = [];
  let rest = value;
  while (rest > 0) { bytes.unshift(rest & 0xff); rest = Math.floor(rest / 256); }
  return [0x80 | bytes.length, ...bytes];
}

function derWrapper(tag: number, body: number[]): number[] {
  return [tag, ...derLength(body.length), ...body];
}

// PKCS#1 ("BEGIN RSA PRIVATE KEY") has to be wrapped before Web Crypto accepts it.
function pkcs1ToPkcs8(pkcs1: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const version = derWrapper(0x02, [0x00]);
  const algorithm = derWrapper(0x30, [0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01, 0x05, 0x00]);
  const key = derWrapper(0x04, [...pkcs1]);
  return new Uint8Array(derWrapper(0x30, [...version, ...algorithm, ...key]));
}

export function privateKeyToPkcs8(pem: string): Uint8Array<ArrayBuffer> {
  const body = PRIVATE_KEY_PEM.exec(pem)?.[1];
  if (!body) throw new Error('A chave salva não está no formato PEM esperado.');
  const bytes = base64ToBytes(body);
  return /-----BEGIN RSA PRIVATE KEY-----/.test(pem) ? pkcs1ToPkcs8(bytes) : bytes;
}

export async function importQzSigningKey(pem: string): Promise<CryptoKey> {
  const pkcs8 = privateKeyToPkcs8(pem);
  return crypto.subtle.importKey('pkcs8', pkcs8, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, ['sign']);
}

// SHA-256 of the key's SubjectPublicKeyInfo; must equal the certificate's own hash.
export async function qzSigningKeyFingerprint(pem: string): Promise<string> {
  const key = await importQzSigningKey(pem);
  const jwk = (await crypto.subtle.exportKey('jwk', key)) as JsonWebKey;
  if (jwk.kty !== 'RSA' || typeof jwk.n !== 'string' || typeof jwk.e !== 'string') {
    throw new Error('A chave salva não é uma chave RSA válida.');
  }
  const publicKey = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, true, []);
  const spki = await crypto.subtle.exportKey('spki', publicKey);
  const digest = await crypto.subtle.digest('SHA-256', spki);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

// Signs the exact bytes QZ Tray handed over; the string must not be re-serialized.
export async function signQzPrintPayload(pem: string, request: string): Promise<string> {
  const key = await importQzSigningKey(pem);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(request));
  const bytes = new Uint8Array(signature);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
