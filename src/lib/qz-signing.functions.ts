import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { QZ_CERTIFICATE_SPKI_SHA256 } from './qz-certificate';
import { qzSigningKeyFingerprint, signQzPrintPayload } from './qz-signing.server';

const signingKeyPem = () => {
  const pem = process.env['QZ_SIGNING_KEY'];
  return pem && pem.includes('PRIVATE KEY') ? pem : null;
};

// Only a key that matches the certificate installed on the Epson computer may sign.
let verifiedPem: string | null = null;
async function verifiedSigningKey(): Promise<string | null> {
  const pem = signingKeyPem();
  if (!pem) return null;
  if (verifiedPem === pem) return pem;
  try {
    if ((await qzSigningKeyFingerprint(pem)) === QZ_CERTIFICATE_SPKI_SHA256) {
      verifiedPem = pem;
      return pem;
    }
  } catch {
    // A unreadable key must fall back to QZ's own authorization prompt.
  }
  return null;
}

export const qzSigningStatus = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({ available: (await verifiedSigningKey()) !== null }));

export const signQzPrintRequest = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ request: z.string().min(1).max(4_000_000) }).parse(input))
  .handler(async ({ data }) => {
    const pem = await verifiedSigningKey();
    if (!pem) throw new Error('Assinatura segura do QZ indisponível. Autorize a impressão na janela do QZ Tray.');
    return { signature: await signQzPrintPayload(pem, data.request) };
  });
