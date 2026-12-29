/** Reference price is presentation only; the canonical price is always used for sales. */
export function promotionReference(price: number, regularPrice?: number | null): number | null {
  return Number.isFinite(price) && price > 0 && typeof regularPrice === 'number' &&
    Number.isFinite(regularPrice) && regularPrice > price ? regularPrice : null;
}

export function parsePromotionPrice(value: string, original: number): number | null {
  if (!/^\d+(?:[,.]\d{1,2})?$/.test(value.trim())) return null;
  const price = Number(value.trim().replace(',', '.'));
  return Number.isFinite(price) && price > 0 && price < original && original <= 999999.99 ? price : null;
}

export function activePromotionReference(price: number, regular?: number | null, applied?: number | null) {
  return applied === price ? promotionReference(price, regular) : null;
}
