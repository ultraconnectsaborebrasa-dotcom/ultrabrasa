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
