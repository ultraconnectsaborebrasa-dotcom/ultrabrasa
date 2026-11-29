import { describe, expect, it } from 'vitest';
import { stableRefresh } from '@/lib/stable-refresh';

describe('Stable polling data', () => {
  it('keeps the same reference for unchanged rows to avoid repeated renders', () => {
    const rows = [{ id: 'a', unread: 2 }];
    expect(stableRefresh(rows, [{ id: 'a', unread: 2 }])).toBe(rows);
  });
  it('applies new messages and payment changes immediately', () => {
    const old = [{ id: 'a', unread: 2, paid: false }];
    const next = [{ id: 'a', unread: 3, paid: true }];
    expect(stableRefresh(old, next)).toBe(next);
  });
  it('applies row removals and handles initially absent settings', () => {
    const next: { enabled: boolean } = { enabled: true };
    expect(stableRefresh<{ enabled: boolean } | null>(null, next)).toBe(next);
    expect(stableRefresh([{ id: 'a' }], [])).toEqual([]);
  });
});