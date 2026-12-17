import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Minus, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { brl } from '@/lib/pdv-store';
import { courierDirectSalesQuery, directSaleQuantity, directSaleTotal, submitCourierDirectSale } from '@/lib/courier-direct-sale';

export function CourierDirectSaleDialog({ free, onClose, onSold }: { free: number; onClose: () => void; onSold: () => void }) {
  const query = useQuery(courierDirectSalesQuery());
  const client = useQueryClient();
  const requestId = useRef(crypto.randomUUID());
  const lock = useRef(false);
  const [quantity, setQuantity] = useState(1);
  const [method, setMethod] = useState('');
  const [customer, setCustomer] = useState('');
  const [busy, setBusy] = useState(false);
  const amount = directSaleQuantity(quantity, free);
  const price = query.data?.price ?? null;
  const total = directSaleTotal(price, amount);
  const sales = query.data?.sales ?? [];
  async function confirm() {
    if (lock.current || !method || amount < 1 || !price) return;
    lock.current = true; setBusy(true);
    try {
      const result = await submitCourierDirectSale({ requestId: requestId.current, quantity: amount, method, customer });
      toast.success(`Venda #${result.number} registrada: ${result.quantity} marmita(s) · ${brl(Number(result.amount))}.`);
      await Promise.all(['delivery-board', 'courier-settlement', 'courier-direct-sales'].map(key => client.invalidateQueries({ queryKey: [key] })));
      onSold();
      onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : 'Não foi possível registrar a venda.'); }
    finally { lock.current = false; setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
    <DialogHeader><DialogTitle>Vender marmita</DialogTitle><DialogDescription>A venda já fica paga e sai das suas marmitas livres.</DialogDescription></DialogHeader>
    {query.isPending && <p role="status">Carregando…</p>}
    {query.error && <p role="alert" className="text-destructive">{query.error.message}</p>}
    {query.data && <>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/50 p-3 text-sm"><span className="min-w-0 break-words"><b>{query.data.product_name ?? 'Marmita'}</b><span className="block text-xs text-muted-foreground">{price ? `${brl(price)} cada` : 'Preço indisponível. Avise a loja.'}</span></span><span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">{free} livre(s)</span></div>
      <div className="space-y-2"><span className="text-sm font-medium">Quantidade</span>
        <div className="flex items-center justify-center gap-4">
          <Button variant="outline" size="icon" className="size-12" aria-label="Diminuir quantidade" disabled={busy || amount <= 1} onClick={() => setQuantity(amount - 1)}><Minus size={20} /></Button>
          <b aria-label="Quantidade de marmitas" className="w-14 text-center text-3xl">{amount}</b>
          <Button variant="outline" size="icon" className="size-12" aria-label="Aumentar quantidade" disabled={busy || amount >= free} onClick={() => setQuantity(amount + 1)}><Plus size={20} /></Button>
        </div>
      </div>
      <div className="space-y-2"><span className="text-sm font-medium">Recebido em</span>
        <div role="radiogroup" aria-label="Forma de pagamento recebida" className="grid grid-cols-2 gap-2">{query.data.methods.map(item => <Button key={item} role="radio" aria-checked={method === item} variant={method === item ? 'default' : 'outline'} className="h-auto min-h-12 whitespace-normal" disabled={busy} onClick={() => setMethod(item)}>{item}</Button>)}</div>
      </div>
      <label className="block space-y-2 text-sm font-medium">Nome do cliente (opcional)<input className="field w-full font-normal" maxLength={120} disabled={busy} value={customer} onChange={event => setCustomer(event.target.value)} /></label>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><span>Total recebido</span><strong className="text-2xl text-primary">{brl(total)}</strong></div>
      <div className="flex flex-wrap justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button><Button className="h-auto min-h-12 whitespace-normal" disabled={busy || !method || amount < 1 || !price} onClick={() => void confirm()}>{busy ? 'Salvando…' : 'Confirmar venda e dar baixa'}</Button></div>
      {sales.length > 0 && <details className="rounded-lg border"><summary className="cursor-pointer p-3 text-sm"><b>Minhas vendas de hoje</b> · {sales.length} · {brl(sales.reduce((sum, sale) => sum + Number(sale.amount), 0))}</summary>
        <ul className="divide-y border-t">{sales.map(sale => <li key={sale.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm"><span>#{sale.number} · {sale.quantity}× · {sale.method}{sale.customer ? ` · ${sale.customer}` : ''}</span><b>{brl(Number(sale.amount))}</b></li>)}</ul>
      </details>}
    </>}
  </DialogContent></Dialog>;
}
