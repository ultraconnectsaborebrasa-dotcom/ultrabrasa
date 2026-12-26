/** Single-flight, reconnectable polling. Critical reads are never retried as writes. */
export function startAdaptivePolling(
  load: () => Promise<boolean>,
  interval: () => number,
  options: { online?: () => boolean; retryMs?: number; maxRetryMs?: number; immediate?: boolean } = {},
) {
  const online = options.online ?? (() => true);
  const retryMs = options.retryMs ?? 3000;
  const maxRetryMs = options.maxRetryMs ?? 30000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false, running = false, queued = false, failures = 0;
  function clear() { if (timer !== undefined) clearTimeout(timer); timer = undefined; }
  function schedule(ms: number) {
    clear();
    if (!stopped) timer = setTimeout(() => { timer = undefined; void run(); }, ms);
  }
  async function run() {
    if (stopped || running) return;
    if (!online()) { schedule(maxRetryMs); return; }
    running = true;
    let ok = false;
    try { ok = await load(); } catch { /* Retry reads only. */ }
    finally {
      running = false;
      if (!stopped) {
        failures = ok ? 0 : Math.min(failures + 1, 20);
        if (queued) { queued = false; void run(); }
        else schedule(ok ? interval() : Math.min(maxRetryMs, retryMs * 2 ** (failures - 1)));
      }
    }
  }
  function wake() {
    if (stopped) return;
    clear();
    if (running) { queued = true; return; }
    void run();
  }
  function stop() { stopped = true; queued = false; clear(); }
  if (options.immediate === false) schedule(interval());
  else wake();
  return { wake, stop };
}
