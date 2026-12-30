import { CupSoda, MessageSquareWarning, Utensils } from 'lucide-react';
import { softDrinkItems } from '@/lib/order-beverages';
import { cn } from '@/lib/utils';
import { customerObservation, splitCatalogOrderNote } from '@/lib/order-observation';
import { deliveryMarmitaQuantity } from '@/lib/delivery';
import { OrderTime } from './OrderTime';

type AttentionItem = { name: string; qty: number; note?: string | null };

export function OrderAttentionBadges({ note, items, className, createdAt, compact = false, showMarmitaCount = false, lateMinutes }: { note?: string | null | undefined; items: AttentionItem[]; className?: string; createdAt?: string | number | null | undefined; compact?: boolean; showMarmitaCount?: boolean; lateMinutes?: number | undefined }) {
  const marmitas = showMarmitaCount ? deliveryMarmitaQuantity({items:items.map(({name,qty})=>({name,qty}))}) : 0;
  const marmitaBadge = marmitas > 0 ? <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-sm font-bold text-primary"><Utensils size={14} aria-hidden="true" />{marmitas} {marmitas === 1 ? 'marmita' : 'marmitas'}</span> : null;
  const drinks = softDrinkItems(items);
  const drinkQuantity = drinks.reduce((total, item) => total + item.qty, 0);
  const observations = [customerObservation(note), ...items.map(item => {
    const text = customerObservation(item.note);
    return text ? `${item.name}: ${text}` : '';
  })].filter(Boolean);
  const hasObservation = observations.length > 0;
  const metadata = splitCatalogOrderNote(note).metadata;
  const catalogInfo = metadata.length > 0 ? <span className="block w-full break-words text-xs font-normal text-muted-foreground">{metadata.join(' · ')}</span> : null;
  if (!metadata.length && !marmitas && !hasObservation && drinks.length === 0 && createdAt === undefined) return null;
  if (compact) return <span aria-label="Avisos da comanda" className={cn('flex flex-wrap gap-1.5', className)}>
    {marmitaBadge}
    {createdAt !== undefined && <OrderTime createdAt={createdAt} compact lateMinutes={lateMinutes}/>}
    {catalogInfo}
    {hasObservation && <span className="inline-flex items-center gap-1 rounded bg-warning/10 px-2 py-1 text-xs font-semibold text-warning"><MessageSquareWarning size={13} aria-hidden="true" />Tem observação</span>}
    {drinks.length > 0 && <span className="inline-flex items-center gap-1 rounded bg-primary/10 px-2 py-1 text-xs font-semibold text-primary"><CupSoda size={13} aria-hidden="true" />Refrigerante · {drinkQuantity}</span>}
  </span>;
  return <span aria-label="Avisos da comanda" className={cn('flex flex-wrap gap-1.5', className)}>
    {marmitaBadge}
    {createdAt !== undefined && <OrderTime createdAt={createdAt} lateMinutes={lateMinutes}/>}
    {catalogInfo}
    {hasObservation && <span title={observations.join(' · ')} className="flex w-full items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 text-sm text-foreground"><MessageSquareWarning size={20} className="shrink-0 text-warning" aria-hidden="true" /><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-warning">Tem observação</span><span className="mt-1 block break-words font-semibold leading-relaxed">{observations.join(' · ')}</span></span></span>}
    {drinks.length > 0 && <span title={drinks.map(item => `${item.qty}× ${item.name}`).join(', ')} className="flex w-full items-start gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground"><CupSoda size={20} className="shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-primary">Tem refrigerante · {drinkQuantity} un.</span><span className="mt-1 block break-words font-semibold">{drinks.map(item => `${item.qty}× ${item.name}`).join(" · ")}</span></span></span>}
  </span>;
}
