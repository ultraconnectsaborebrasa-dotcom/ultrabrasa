import { useState } from 'react';
import { Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { Delivery } from '@/lib/delivery';

export function ReleaseDeliveryControl({ compact = false, delivery, busy, onRelease }: {
  compact?: boolean;
  delivery: Delivery;
  busy: boolean;
  onRelease: (delivery: Delivery) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  if (!delivery.courier_id || !['Aguardando preparo', 'Pronto para entrega', 'Em rota'].includes(delivery.status)) return null;
  async function confirm() {
    if (busy || saving) return;
    setSaving(true);
    try { if (await onRelease(delivery)) setOpen(false); }
    finally { setSaving(false); }
  }
  return <>
    <Button size="sm" variant="outline" className={compact ? "h-7 gap-1 px-1.5 text-[11px] [&_svg]:size-3" : undefined} disabled={busy} aria-label={`Retirar pedido ${delivery.number} do motoboy`} onClick={() => setOpen(true)}><Undo2 size={14} />{compact ? 'Liberar' : 'Retirar do motoboy'}</Button>
    {open && <div role="dialog" aria-modal="true" aria-label={`Retirar pedido ${delivery.number} do motoboy`} className="fixed inset-0 z-50 grid place-items-center bg-background/95 p-4">
      <div className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-5 shadow-xl">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-primary/10 p-3 text-primary"><Undo2 size={22} /></span><div><h3 className="text-lg font-bold">Voltar para designação?</h3><p className="text-sm text-muted-foreground">#{delivery.number} · {delivery.customer}</p></div></div>
        <p className="text-sm">A entrega sai deste motoboy e volta para <b>Entregas para designar</b>. Você poderá escolher outro entregador.</p>
        <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">Não cancela a comanda, não dá baixa na entrega e não altera os pagamentos. Se já saiu, confirme com o motoboy antes de retirar.</p>
        <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={saving} onClick={() => setOpen(false)}>Manter com motoboy</Button><Button disabled={busy || saving} onClick={() => void confirm()}>{saving ? 'Retirando…' : 'Retirar e voltar à fila'}</Button></div>
      </div>
    </div>}
  </>;
}