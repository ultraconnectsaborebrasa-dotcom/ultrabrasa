import { promotionReference } from '@/lib/catalog-promotion';
import { brl } from '@/lib/pdv-store';
export function CatalogPrice({ price, regularPrice, className = '' }: { price: number; regularPrice?: number | null | undefined; className?: string }) {
  const reference = promotionReference(price, regularPrice);
  return <span className="inline-flex min-w-0 max-w-full flex-col items-start leading-tight">
    {reference !== null && <span className="flex max-w-full flex-col items-start gap-0.5 text-[11px] sm:flex-row sm:flex-wrap sm:items-center sm:gap-1.5 sm:text-xs">
      <span className="rounded bg-red-600 px-1.5 py-0.5 font-extrabold text-white">PROMOÇÃO</span>
      <s className="font-medium text-muted-foreground">De {brl(reference)}</s>
    </span>}
    <span className={`whitespace-nowrap ${className}`}>{brl(price)}</span>
  </span>;
}
