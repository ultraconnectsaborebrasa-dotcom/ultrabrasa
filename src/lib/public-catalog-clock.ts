/** Public UI clock: no network, no background timer, immediate refresh on return. */
export function watchPublicCatalogClock(
  update: () => void,
  visibility: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'> = document,
  intervalMs = 30_000,
) {
  let timer: ReturnType<typeof setInterval> | undefined;
  let stopped = false;
  function clear() { if (timer !== undefined) clearInterval(timer); timer = undefined; }
  function resume() {
    clear();
    if (stopped || visibility.hidden) return;
    update();
    timer = setInterval(() => { if (!stopped && !visibility.hidden) update(); }, intervalMs);
  }
  // Initial hydration also needs the current time when a newly opened tab is hidden.
  if (visibility.hidden) update(); else resume();
  visibility.addEventListener('visibilitychange', resume);
  return () => { stopped = true; clear(); visibility.removeEventListener('visibilitychange', resume); };
}
