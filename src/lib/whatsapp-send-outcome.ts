/** A gateway timeout/server failure is not proof that Meta rejected a send. */
export function whatsappSendOutcome(error: unknown, accepted = false): 'failed' | 'unknown' {
  if (accepted) return 'unknown';
  const message = error instanceof Error ? error.message : String(error);
  const http = /^WhatsApp \[(\d{3})\]:/.exec(message);
  const status = http ? Number(http[1]) : 0;
  // Transport/proxy failures, timeout, rate limiting and malformed responses
  // are ambiguous; never use this classification to retry a send.
  return status >= 400 && status < 500 && ![408, 425, 429, 499].includes(status) ? 'failed' : 'unknown';
}

/** An unavailable connector should not consume more queued jobs in this run.
 * The attempted send remains ambiguous; this is NOT permission to retry it. */
export function whatsappGatewayUnavailable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  const status = Number(/^WhatsApp \[(\d{3})\]:/.exec(message)?.[1] ?? 0);
  return status >= 500 && status < 600 || [408, 425, 429, 499].includes(status)
    || message.startsWith('WhatsApp transporte indisponível:');
}
