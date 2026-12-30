import { queryOptions } from '@tanstack/react-query';
import { getPublicCatalog } from './catalog.functions';
import { createPublicCatalogPeerRead } from './public-catalog-peer';

const readFromBrowser = createPublicCatalogPeerRead(() => getPublicCatalog(), () =>
  typeof window !== 'undefined' && typeof window.BroadcastChannel === 'function'
    ? new window.BroadcastChannel('ultrabrasa-public-catalog-v1') : null);

// Both public routes share the same key and freshness policy. Checkout still
// validates prices and stock against the canonical database on submission.
export const publicCatalogQuery = queryOptions({
  queryKey: ['public-catalog'],
  queryFn: () => typeof window === 'undefined' ? getPublicCatalog() : readFromBrowser(),
  staleTime: 20_000,
  refetchInterval: 20_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: 'always',
});
