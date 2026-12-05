/** UI-only reads pause off-screen; notification and recovery loops stay independent. */
export function startVisiblePolling(
  load: () => Promise<unknown>,
  intervalMs: number,
  visibility: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> = document,
) {
  let stopped = false;
  let inFlight = false;
  const refresh = () => {
    if (stopped || visibility.hidden || inFlight) return;
    inFlight = true;
    void Promise.resolve().then(load).catch(() => {
      console.error('Visible screen refresh failed');
    }).finally(() => { inFlight = false; });
  };
  refresh();
  const timer = setInterval(refresh, intervalMs);
  visibility.addEventListener('visibilitychange', refresh);
  return () => {
    stopped = true;
    clearInterval(timer);
    visibility.removeEventListener('visibilitychange', refresh);
  };
}