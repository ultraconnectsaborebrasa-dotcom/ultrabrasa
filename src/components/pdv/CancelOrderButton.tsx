import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

/** Cancelamento com motivo em janela própria (window.prompt não funciona no app de computador). */
export function CancelOrderButton({ orderId, number, hadPayment, onDone, size = 'sm', label = 'Cancelar' }: { orderId: string; number: number; hadPayment?: boolean; onDone?: () => void; size?: 'sm' | 'default'; label?: string }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  async function confirm() {
    if (busy) return;
    if (reason.trim().length < 3) { toast.error('Informe o motivo do cancelamento.'); return; }
    setBusy(true);
    try {
      const { error } = await supabase.rpc('close_pdv_order', { _id: orderId, _reason: reason.trim() });
      if (error) throw new Error(error.message);
      toast.success(`Pedido #${number} cancelado`);
      if (hadPayment) toast.warning('Este pedido tinha pagamento informado — verifique eventual devolução.');
      for (const key of ['delivery-board','courier-settlement','delivery-receivables','courier-operations']) void queryClient.invalidateQueries({queryKey:[key]});
      setOpen(false); setReason(''); onDone?.();
    } catch(error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível cancelar. Consulte o pedido antes de tentar novamente.');
    } finally { setBusy(false); }
  }
  return <>
    <Button variant="destructive" size={size} onClick={() => setOpen(true)}>{label}</Button>
    <Dialog open={open} onOpenChange={v => { if (!busy) setOpen(v); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar pedido #{number}?</DialogTitle>
          <DialogDescription>O estoque volta para os produtos. Cancelar não estorna pagamentos nem cancela uma nota fiscal. Se já recebeu, confira a devolução ao cliente.</DialogDescription>
        </DialogHeader>
        <input autoFocus className="field w-full" maxLength={200} placeholder="Motivo do cancelamento" value={reason} onChange={e => setReason(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') void confirm(); }} />
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => setOpen(false)}>Voltar</Button>
          <Button variant="destructive" disabled={busy || reason.trim().length < 3} onClick={() => void confirm()}>{busy ? 'Cancelando…' : 'Confirmar cancelamento'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </>;
}
