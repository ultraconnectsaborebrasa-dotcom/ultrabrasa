import type { PublicCatalog } from './catalog';

// Public read-only menu only. Never share private PDV, checkout, auth or GPS.
// No storage, waiting, leader election, or network requests of our own.
// Expire from the original request start, not from receipt/rebroadcast.
const TTL = 1000;
type PeerMessage = { started: number; catalog: PublicCatalog };
type Peer = Pick<BroadcastChannel,'postMessage'|'addEventListener'>;
function validCatalog(value: unknown): value is PublicCatalog {
  if (!value || typeof value !== 'object') return false;
  const v = value as Partial<PublicCatalog>;
  return typeof v.stockExhausted === 'boolean' && Array.isArray(v.products)
    && (v.settings === null || (typeof v.settings === 'object' && !!v.settings))
    && (v.dailyOffer === null || (typeof v.dailyOffer === 'object' && !!v.dailyOffer));
}
export function createPublicCatalogPeerRead(load: () => Promise<PublicCatalog>, connect: () => Peer | null, now = Date.now) {
  let peer: Peer | null = null;
  let initialized = false;
  let recent: PeerMessage | null = null;
  return async (): Promise<PublicCatalog> => {
    if (!initialized) {
      initialized = true;
      try {
        peer = connect();
        peer?.addEventListener('message', (event: MessageEvent) => {
          const message = event.data as Partial<PeerMessage> | null;
          if (!message || typeof message.started !== 'number' || !Number.isFinite(message.started)
            || message.started > now() || now() - message.started >= TTL || !validCatalog(message.catalog)) return;
          if (!recent || message.started > recent.started) recent = {started: message.started, catalog: message.catalog};
        });
      } catch { peer = null; }
    }
    const started = now();
    if (recent && started >= recent.started && started - recent.started < TTL) return recent.catalog;
    recent = null;
    const catalog = await load();
    if (peer && now() >= started && now() - started < TTL) {
      try { peer.postMessage({started,catalog}); } catch { /* unsupported/closed channel: original read succeeded */ }
    }
    return catalog;
  };
}
