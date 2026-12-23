import { CupSoda, MessageSquareWarning } from 'lucide-react';
import { softDrinkItems } from '@/lib/order-beverages';
import { cn } from '@/lib/utils';
import { customerObservation } from '@/lib/order-observation';

type AttentionItem = { name: string; qty: number; note?: string | null };

export function OrderAttentionBadges({ note, items, className }: { note?: string | null | undefined; items: AttentionItem[]; className?: string }) {
  const drinks = softDrinkItems(items);
  const drinkQuantity = drinks.reduce((total, item) => total + item.qty, 0);
  const observations = [customerObservation(note), ...items.map(item => {
    const text = customerObservation(item.note);
    return text ? `${item.name}: ${text}` : '';
  })].filter(Boolean);
  const hasObservation = observations.length > 0;
  if (!hasObservation && drinks.length === 0) return null;
  return <span aria-label="Avisos da comanda" className={cn('flex flex-wrap gap-1.5', className)}>
    {hasObservation && <span title={observations.join(' · ')} className="flex w-full items-start gap-2 rounded-lg border-2 border-warning bg-warning/20 px-3 py-2 text-sm font-bold text-foreground shadow-sm"><MessageSquareWarning size={22} className="shrink-0 text-warning" aria-hidden="true" /><span className="min-w-0"><span className="block uppercase tracking-wide">Tem observação</span><span className="block break-words font-semibold">{observations.join(' · ')}</span></span></span>}
    {drinks.length > 0 && <span title={drinks.map(item => `${item.qty}× ${item.name}`).join(', ')} className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-xs font-bold text-primary"><CupSoda size={14} className="shrink-0" aria-hidden="true" />Tem refrigerante · {drinkQuantity} un.</span>}
  </span>;
}
