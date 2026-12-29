/**
 * Keep a same-document history entry in front of the authenticated PDV.
 * Handle popstate before the router sees it, restoring the entry synchronously
 * instead of racing asynchronous history.forward() calls.
 * The OS, browser tab close and cross-document history jumps are outside this guard.
 */
export function installPdvBackGuard(onBlocked: () => void, browser: Window = window) {
  const { history, location } = browser;
  if (location.pathname !== '/') return () => {};
  const marker = '__ultraPdvBackGuard';
  const href = location.pathname + location.search + location.hash;
  const existing = history.state ?? {};
  const guardState = existing[marker] ? existing : {
    ...existing,
    [marker]: true,
    __TSR_index: (typeof existing.__TSR_index === 'number' ? existing.__TSR_index : 0) + 1,
    key: Math.random().toString(36).slice(2),
    __TSR_key: Math.random().toString(36).slice(2),
  };
  if (!existing[marker]) history.pushState(guardState, '', href);
  const block = (event: PopStateEvent) => {
    event.stopImmediatePropagation();
    // Use the protected route, not the destination that was just popped.
    history.pushState(guardState, '', href);
    onBlocked();
  };
  browser.addEventListener('popstate', block, true);
  return () => browser.removeEventListener('popstate', block, true);
}
