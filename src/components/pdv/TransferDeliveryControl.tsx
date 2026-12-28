import { useState } from 'react';
import { ArrowLeftRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { canReceiveCourierAssignments, isCourierAvailable, deliveryExchangeError, marmitaSelectionError, type Courier, type Delivery } from '@/lib/delivery';

export function TransferDeliveryControl({ compact = false, delivery, deliveries, couriers, busy, onTransfer, onExchange }: {
  compact?: boolean;
  delivery: Delivery;
  deliveries: Delivery[];
  couriers: Courier[];
  busy: boolean;
  onTransfer: (deliveryId: string, courierId: string) => Promise<boolean>;
  onExchange?: ((first: Delivery, second: Delivery) => Promise<boolean>) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [courierId, setCourierId] = useState('');
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'transfer' | 'exchange'>('transfer');
  const [otherId, setOtherId] = useState('');
  const candidates = couriers.filter(courier => canReceiveCourierAssignments(courier) && isCourierAvailable(courier) && courier.id !== delivery.courier_id);
  const otherDeliveries = deliveries.filter(item => item.id !== delivery.id && item.courier_id && candidates.some(courier => courier.id === item.courier_id) && ['Pronto para entrega', 'Em rota'].includes(item.status));
  const other = otherDeliveries.find(item => item.id === otherId);
  const selectedError = mode === 'exchange' ? (other ? deliveryExchangeError(delivery, other, couriers, deliveries) : null) : courierId ? marmitaSelectionError(candidates.find(courier => courier.id === courierId), deliveries, [delivery]) : null;

  async function confirm() {
    if (busy || saving || selectedError || (mode === 'transfer' ? !courierId : !other || !onExchange)) return;
    setSaving(true);
    try {
      const saved = mode === 'exchange' && other && onExchange ? await onExchange(delivery, other) : await onTransfer(delivery.id, courierId);
      if (saved) { setOpen(false); setCourierId(''); setOtherId(''); }
    } finally { setSaving(false); }
  }

  return <>
    <Button size="sm" variant="outline" className={compact ? "h-7 gap-1 px-1.5 text-[11px] [&_svg]:size-3" : undefined} disabled={busy || !candidates.length} onClick={() => { setMode('transfer'); setOpen(true); }}><ArrowLeftRight size={14} />Transferir</Button>
    {onExchange && delivery.courier_id && <Button size="sm" variant="outline" className={compact ? "h-7 gap-1 px-1.5 text-[11px] [&_svg]:size-3" : undefined} disabled={busy || !otherDeliveries.length} onClick={() => { setMode('exchange'); setOpen(true); }}><ArrowLeftRight size={14} />Trocar entrega</Button>}
    {open && <div role="dialog" aria-modal="true" aria-label={`Transferir pedido ${delivery.number}`} className="fixed inset-0 z-50 grid place-items-center bg-background/95 p-4"><div className="w-full max-w-md rounded-2xl border bg-card p-5 shadow-xl">
      <div className="flex items-start gap-3"><div className="min-w-0 flex-1"><h3 className="text-lg font-bold">{mode === 'exchange' ? 'Trocar entrega' : 'Transferir pedido'} #{delivery.number}</h3><p className="text-sm text-muted-foreground">{delivery.customer} · {couriers.find(courier => courier.id === delivery.courier_id)?.name ?? 'Sem motoboy'}</p></div><Button size="icon" variant="ghost" disabled={saving} aria-label="Fechar transferência" onClick={() => setOpen(false)}><X size={18} /></Button></div>
      {mode === 'transfer' ? <label className="mt-4 block text-sm font-medium">Novo entregador<select className="field mt-1" disabled={saving} value={courierId} onChange={event => setCourierId(event.target.value)}><option value="">Selecione</option>{candidates.map(courier => { const error = marmitaSelectionError(courier, deliveries, [delivery]); return <option key={courier.id} value={courier.id} disabled={Boolean(error)}>{courier.name}{error ? ` · ${error}` : ''}</option>; })}</select></label> : <label className="mt-4 block text-sm font-medium">Entrega do outro motoboy<select className="field mt-1" disabled={saving} value={otherId} onChange={event => setOtherId(event.target.value)}><option value="">Selecione a entrega para trocar</option>{otherDeliveries.map(item => <option key={item.id} value={item.id}>#{item.number} · {item.customer} · {couriers.find(courier => courier.id === item.courier_id)?.name}</option>)}</select></label>}
      {mode === 'exchange' && other && <div className="mt-3 space-y-2 border-y py-3 text-sm"><p>#{delivery.number} · {delivery.customer} → <b>{couriers.find(courier => courier.id === other.courier_id)?.name}</b></p><p>#{other.number} · {other.customer} → <b>{couriers.find(courier => courier.id === delivery.courier_id)?.name}</b></p></div>}
      {selectedError && <p role="alert" className="mt-3 rounded-lg bg-destructive/10 p-3 text-sm text-destructive">{selectedError}</p>}
      <p className="mt-3 text-xs text-muted-foreground">A entrega não será marcada como concluída e o pagamento não será alterado.</p>
      <div className="mt-5 flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Cancelar</Button><Button disabled={busy || saving || (mode === 'transfer' ? !courierId : !other) || Boolean(selectedError)} onClick={() => void confirm()}>{saving ? 'Salvando…' : mode === 'exchange' ? 'Confirmar troca' : 'Confirmar transferência'}</Button></div>
    </div></div>}
  </>;
}
