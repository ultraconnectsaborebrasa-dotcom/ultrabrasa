/** Keep external-store snapshots stable when a poll returns identical JSON data. */
export function stableRefresh<T>(previous: T, incoming: T): T {
  return JSON.stringify(previous) === JSON.stringify(incoming) ? previous : incoming;
}