import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Delivery } from '@/lib/delivery';
import { canFinishDelivery } from '@/lib/delivery';
import { isUrgentDelivery } from '@/lib/delivery-priority';

export type ToggleDeliveryUrgency = (delivery: Delivery, urgent: boolean) => void;
export function DeliveryUrgencyBadge({ delivery, courier = false }: { delivery: Delivery; courier?: boolean }) {
  if (!isUrgentDelivery(delivery)) return null;
  return <span className="inline-flex items-center gap-1 rounded border border-red-500 bg-red-500/15 px-1.5 py-0.5 text-xs font-bold text-red-500"><AlertTriangle size={13} aria-hidden="true"/>URGENTE{courier ? ' · Prioridade da loja' : ''}</span>;
}
export function DeliveryUrgencyButton({ delivery, busy, onToggle }: { delivery: Delivery; busy: boolean; onToggle?: ToggleDeliveryUrgency | undefined }) {
  if (!onToggle || !canFinishDelivery(delivery.status)) return null;
  const urgent = isUrgentDelivery(delivery);
  return <Button type="button" size="sm" variant="outline" aria-pressed={urgent} aria-label={` ${urgent ? 'Remover urgência' : 'Marcar urgente'} do pedido #${delivery.number}`.trim()} className={`h-8 gap-1 px-2 text-xs ${urgent ? 'border-red-500 text-red-500' : ''}`} disabled={busy} onClick={() => onToggle(delivery, !urgent)}><AlertTriangle size={13}/>{urgent ? 'Retirar urgência' : 'Urgente'}</Button>;
}
