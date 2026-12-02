import { useRef, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { brl } from '@/lib/pdv-store';
import { moneyInput } from '@/lib/order-adjustments';
import type { CashierPayment } from '@/lib/cashier-sale';

export function ReceiveAndSendDialog({
  total,
  methods,
  busy,
  delivery = false,
  onClose,
  onConfirm,
}: {
  total: number;
  methods: string[];
  busy: boolean;
  delivery?: boolean;
  onClose: () => void;
  onConfirm: (method: string, payments?: CashierPayment[]) => Promise<void>;
}) {
  const [method, setMethod] = useState('');
  const [split, setSplit] = useState(false);
  const [method2, setMethod2] = useState('');
  const [amount1, setAmount1] = useState('');
  const firstAmount = Math.round(moneyInput(amount1) * 100) / 100;
  const remainder = Math.round((total - firstAmount) * 100) / 100;
  const splitValid = !!method2 && method2 !== method && Number.isFinite(firstAmount) && firstAmount > 0 && remainder > 0;
  const ready = !!method && (!split || splitValid);
  const lock = useRef(false);

  async function confirm() {
    if (lock.current || busy || !ready) return;
    lock.current = true;
    try {
      if (split) await onConfirm(method, [{ method, amount: firstAmount }, { method: method2, amount: remainder }]);
      else await onConfirm(method);
    } finally {
      lock.current = false;
    }
  }

  return (
    <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Receber pagamento</DialogTitle>
        </DialogHeader>
        <div className="flex items-center justify-between border-y py-4">
          <span>Valor a receber</span>
          <strong className="text-2xl text-primary">{brl(total)}</strong>
        </div>
        <label className="space-y-2 text-sm">
          Forma de pagamento
          <select
            aria-label="Forma de pagamento do novo pedido"
            className="field w-full"
            value={method}
            disabled={busy}
            onChange={event => setMethod(event.target.value)}
          >
            <option value="">Selecione</option>
            {methods.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={split} disabled={busy} onChange={event => setSplit(event.target.checked)} />
          Cliente pagou com duas formas
        </label>
        {split && <div className="space-y-3 border-y py-3 text-sm">
          <label className="block space-y-1">
            Valor pago em {method || '1ª forma'}
            <input aria-label="Valor da primeira forma" inputMode="decimal" className="field w-full" placeholder="0,00" value={amount1} disabled={busy} onChange={event => setAmount1(event.target.value)} />
          </label>
          <label className="block space-y-1">
            Segunda forma
            <select aria-label="Segunda forma de pagamento" className="field w-full" value={method2} disabled={busy} onChange={event => setMethod2(event.target.value)}>
              <option value="">Selecione</option>
              {methods.filter(item => item !== method).map(item => <option key={item} value={item}>{item}</option>)}
            </select>
          </label>
          <div className="flex justify-between gap-2"><span>Restante em {method2 || '2ª forma'}</span><strong>{Number.isFinite(remainder) && firstAmount > 0 && remainder > 0 ? brl(remainder) : '—'}</strong></div>
        </div>}
        <p className="text-sm text-muted-foreground">
          {delivery
            ? 'O pagamento será registrado e o Delivery ficará pronto para designar o entregador, sem enviar à cozinha e sem concluir a entrega. A comanda do caixa será impressa automaticamente.'
            : 'O pagamento será registrado e o pedido finalizado, sem enviar à cozinha. A comanda do caixa será impressa automaticamente.'}
        </p>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button>
          <Button disabled={busy || !ready} onClick={() => void confirm()}>
            <CreditCard className="mr-2 h-4 w-4" />
            {busy ? 'Recebendo…' : delivery ? 'Receber, imprimir e deixar pronto' : 'Receber, imprimir e finalizar'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
