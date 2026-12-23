import { CupSoda, MessageSquareWarning } from 'lucide-react';
import { softDrinkItems } from '@/lib/order-beverages';
import { cn } from '@/lib/utils';

type AttentionItem = { name: string; qty: number; note?: string | null };

export function OrderAttentionBadges({ note, items, className }: { note?: string | null | undefined; items: AttentionItem[]; className?: string }) {
  const drinks = softDrinkItems(items);
  const drinkQuantity = drinks.reduce((total, item) => total + item.qty, 0);
  const hasObservation = Boolean(note?.trim() || items.some(item => item.note?.trim()));
  if (!hasObservation && drinks.length === 0) return null;
  return <span aria-label="Avisos da comanda" className={cn('flex flex-wrap gap-1.5', className)}>
    {hasObservation && <span title="Há observação geral ou em um item desta comanda" className="inline-flex items-center gap-1 rounded-md border border-warning/40 bg-warning/15 px-2 py-1 text-xs font-bold text-warning"><MessageSquareWarning size={14} className="shrink-0" aria-hidden="true" />Tem observação</span>}
    {drinks.length > 0 && <span title={drinks.map(item => `${item.qty}× ${item.name}`).join(', ')} className="inline-flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 text-xs font-bold text-primary"><CupSoda size={14} className="shrink-0" aria-hidden="true" />Tem refrigerante · {drinkQuantity} un.</span>}
  </span>;
}
