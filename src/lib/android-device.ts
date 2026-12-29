import { z } from 'zod';

export function supportsAutomaticAndroidGps(userAgent: string): boolean {
  const version = userAgent.match(/UltraconnectEntregas\/(\d+)\.(\d+)/);
  return !!version && (Number(version[1]) > 1 || (Number(version[1]) === 1 && Number(version[2]) >= 7));
}

export function supportsPersistentAndroidGps(userAgent: string): boolean {
  const version = userAgent.match(/UltraconnectEntregas\/(\d+)\.(\d+)/);
  return !!version && (Number(version[1]) > 1 || (Number(version[1]) === 1 && Number(version[2]) >= 12));
}

// The WebView intercepts this fragment before navigation: no capability in HTTP URLs or logs.
export function androidGpsHandoff(code: string, explicit = false): string {
  if (!/^[a-f0-9]{32}$/.test(code)) throw new Error('Ativação inválida. Tente novamente.');
  return `/android-login#courier-device=${code}&activate=${explicit ? '1' : '0'}`;
}

export const androidPairInput = z.object({
  action: z.literal('pair'),
  code: z.string().regex(/^[a-f0-9]{32}$/),
  secret: z.string().regex(/^[a-f0-9]{64}$/),
  fcmToken: z.string().max(4096).optional(),
});
export const androidExchangeInput = z.discriminatedUnion('action', [
  z.object({ action: z.literal('push-token'), token: z.string().min(10).max(4096) }),
  z.object({ action: z.enum(['status', 'resume', 'pause']) }),
  z.object({ action: z.literal('location'), latitude: z.number().finite().min(-90).max(90), longitude: z.number().finite().min(-180).max(180), accuracy: z.number().finite().min(0).max(100000), observedAt: z.string().datetime() }),
]);
export function deviceBearer(value: string | null): string | null {
  return value?.match(/^Bearer ([a-f0-9]{64})$/)?.[1] ?? null;
}
export async function sha256(value: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
export function newPairCode(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
}
// Only an explicit credential denial is permanent. A database/network outage must not
// revoke the phone's local consent or require a new pairing.
export function androidExchangeErrorStatus(message: string): 400 | 401 | 409 | 503 {
  if (message === 'Aparelho sem autorização') return 401;
  if (message === 'A localização é obrigatória durante o turno. Registre a saída para desativar.') return 409;
  if (message === 'Localização inválida ou antiga') return 400;
  return 503;
}
