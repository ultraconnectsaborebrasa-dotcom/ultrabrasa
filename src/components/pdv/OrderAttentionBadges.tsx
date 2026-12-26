import { CupSoda, MessageSquareWarning } from 'lucide-react';
import { softDrinkItems } from '@/lib/order-beverages';
import { cn } from '@/lib/utils';
import { customerObservation } from '@/lib/order-observation';
import { OrderTime } from './OrderTime';

type AttentionItem = { name: string; qty: number; note?: string | null };

export function OrderAttentionBadges({ note, items, className, createdAt }: { note?: string | null | undefined; items: AttentionItem[]; className?: string; createdAt?: string | number | null | undefined }) {
  const drinks = softDrinkItems(items);
  const drinkQuantity = drinks.reduce((total, item) => total + item.qty, 0);
  const observations = [customerObservation(note), ...items.map(item => {
    const text = customerObservation(item.note);
    return text ? `${item.name}: ${text}` : '';
  })].filter(Boolean);
  const hasObservation = observations.length > 0;
  if (!hasObservation && drinks.length === 0 && createdAt === undefined) return null;
  return <span aria-label="Avisos da comanda" className={cn('flex flex-wrap gap-1.5', className)}>
    {createdAt !== undefined && <OrderTime createdAt={createdAt}/>}
    {hasObservation && <span title={observations.join(' · ')} className="flex w-full items-start gap-2 rounded-lg border border-warning/50 bg-warning/10 px-3 py-2 text-sm text-foreground"><MessageSquareWarning size={20} className="shrink-0 text-warning" aria-hidden="true" /><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-warning">Tem observação</span><span className="mt-1 block break-words font-semibold leading-relaxed">{observations.join(' · ')}</span></span></span>}
    {drinks.length > 0 && <span title={drinks.map(item => `${item.qty}× ${item.name}`).join(', ')} className="flex w-full items-start gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-sm text-foreground"><CupSoda size={20} className="shrink-0 text-primary" aria-hidden="true" /><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wide text-primary">Tem refrigerante · {drinkQuantity} un.</span><span className="mt-1 block break-words font-semibold">{drinks.map(item => `${item.qty}× ${item.name}`).join(" · ")}</span></span></span>}
  </span>;
}
