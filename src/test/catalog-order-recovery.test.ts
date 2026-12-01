import { describe, expect, it } from 'vitest';
import { restorePlacedCatalogOrder } from '@/lib/catalog';

describe('saved catalog order recovery', () => {
  const receipt = { code: 'C1193', link: 'https://wa.me/5573982423404', createdAt: Date.parse('2026-11-30T15:54:27Z') };
  it('does not restore yesterday’s C1193 when the customer returns December 1', () => {
    expect(restorePlacedCatalogOrder(JSON.stringify(receipt), new Date('2026-12-01T13:27:38Z'))).toBeNull();
  });
  it('preserves same-day resend without creating another order', () => {
    expect(restorePlacedCatalogOrder(JSON.stringify(receipt), new Date('2026-11-30T16:00:00Z'))).toEqual(receipt);
  });
  it('uses the store day rather than UTC midnight', () => {
    const saved = { ...receipt, createdAt: Date.parse('2026-12-01T02:59:00Z') };
    expect(restorePlacedCatalogOrder(JSON.stringify(saved), new Date('2026-12-01T03:00:00Z'))).toBeNull();
  });
  it('discards legacy receipts without a creation date', () => {
    expect(restorePlacedCatalogOrder(JSON.stringify({ code: receipt.code, link: receipt.link }))).toBeNull();
  });
  it('rejects malformed and future receipts', () => {
    expect(restorePlacedCatalogOrder('{')).toBeNull();
    expect(restorePlacedCatalogOrder(JSON.stringify(receipt), new Date('2026-11-30T15:00:00Z'))).toBeNull();
  });
});