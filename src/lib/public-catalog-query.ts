import { queryOptions } from '@tanstack/react-query';
import { getPublicCatalog } from './catalog.functions';

// Both public routes share the same key and freshness policy. Checkout still
// validates prices and stock against the canonical database on submission.
export const publicCatalogQuery = queryOptions({
  queryKey: ['public-catalog'],
  queryFn: () => getPublicCatalog(),
  staleTime: 20_000,
  refetchInterval: 20_000,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: 'always',
});
