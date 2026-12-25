import { OrderContactInfo } from './OrderContactInfo';
import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { InvoiceToggle, type OrderInvoice } from './InvoiceToggle';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { submitManualPayment } from '@/lib/manual-payment';
import { brl } from '@/lib/pdv-store';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { OrderAdjustmentFields } from './OrderAdjustmentFields';
import { adjustmentTotal, moneyInput } from '@/lib/order-adjustments';
import { EmployeeConsumptionSelect } from './EmployeeConsumptionSelect';
import { EMPLOYEE_CONSUMPTION_METHOD, isEmployeeConsumptionMethod } from '@/lib/employee-consumption';

export function ManualPaymentDialog({ order, methods, claimedAt, markReady = false, onClose, onPaid, onEdit, onInvoiceSaved }: { claimedAt?: string | undefined; order: { customerPhone?: string | null | undefined; type?: string | undefined; delivery?: { address?: Partial<import('@/lib/delivery').DeliveryAddress> | undefined } | undefined; id: string; number: number; total: number; discount?: number; fee?: number; extraFee?: number; serviceAmount?: number; createdAt?: string | number | undefined; note?: string | undefined; items?: { price: number; qty: number; name?: string; note?: string }[]; invoice?: OrderInvoice | null | undefined; balanceDue?: number | null | undefined }; methods: string[]; markReady?: boolean; onClose: () => void; onPaid: (method: string) => void | Promise<void>; onEdit?: (() => void) | undefined; onInvoiceSaved?: (() => void | Promise<void>) | undefined }) {
  const [method, setMethod] = useState('');
  const [split, setSplit] = useState(false);
  const [method2, setMethod2] = useState('');
  const [amount1, setAmount1] = useState('');
  const [employee, setEmployee] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const employeeEntry = useRef<string | null>(null);
  const [discount, setDiscount] = useState(String(order.discount ?? 0));
  const [extra, setExtra] = useState(String(order.extraFee ?? 0));
  const subtotal = order.items?.reduce((sum, item) => sum + item.price * item.qty, 0) ?? order.total + (order.discount ?? 0) - (order.fee ?? 0) - (order.serviceAmount ?? 0);
  let total = order.total;
  let valid = true;
  try { total = adjustmentTotal(subtotal, (order.fee ?? 0) - (order.extraFee ?? 0), order.serviceAmount ?? 0, moneyInput(discount), moneyInput(extra)); } catch { valid = false; }
  let a1 = 0;
  try { a1 = moneyInput(amount1); } catch { a1 = -1; }
  const a2 = Math.round((total - a1) * 100) / 100;
  const employeeMode = isEmployeeConsumptionMethod(method);
  const splitOk = !split || (!!method2 && a1 > 0 && a2 > 0);
  const ready = !!method && valid && splitOk && (!employeeMode || (!!employee && total > 0));
  const due = Number(order.balanceDue ?? 0);

  async function payDue() {
    if (lock.current || !method) return;
    lock.current = true; setBusy(true);
    try {
      const { error } = await supabase.rpc('pay_pdv_balance', { order_id: order.id, payment_method: method });
      if (error) throw new Error(error.message);
      await onPaid(method); toast.success(`Diferença do pedido #${order.number} recebida`); onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível receber a diferença.'); }
    finally { lock.current = false; setBusy(false); }
  }

  if (due > 0) return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Receber diferença · Pedido #{order.number}</DialogTitle></DialogHeader><OrderAttentionBadges createdAt={order.createdAt ?? null} note={order.note} items={(order.items ?? []).map(item => ({ ...item, name: item.name ?? "Item" }))}/><OrderContactInfo phone={order.customerPhone} type={order.type} address={order.delivery?.address} claimedAt={claimedAt} onOpen={onClose}/><p className="text-sm text-muted-foreground">A comanda já estava paga e recebeu novos itens.</p><div className="flex items-center justify-between border-y py-4"><span>Falta receber</span><strong className="text-2xl text-primary">{brl(due)}</strong></div><label className="space-y-2 text-sm">Forma de pagamento<select aria-label="Forma de pagamento" className="field w-full" value={method} disabled={busy} onChange={e => setMethod(e.target.value)}><option value="">Selecione</option>{methods.map(m => <option key={m} value={m}>{m}</option>)}</select></label><div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button><Button disabled={busy || !method} onClick={() => void payDue()}>{busy ? 'Salvando…' : 'Receber diferença'}</Button></div></DialogContent></Dialog>;

  async function confirm() {
    if (lock.current || !ready) return;
    lock.current = true; setBusy(true);
    try {
      if (employeeMode) {
        employeeEntry.current ??= crypto.randomUUID();
        const { error } = await supabase.rpc('pay_pdv_employee_consumption', { p_order: order.id, p_person: employee, p_entry: employeeEntry.current, p_discount: moneyInput(discount), p_extra: moneyInput(extra), p_mark_ready: markReady });
        if (error) throw new Error(error.message);
      } else if (split) {
        const { error } = await supabase.rpc('pay_pdv_split', { p_order: order.id, p_payments: [{ method, amount: a1 }, { method: method2, amount: a2 }], p_discount: moneyInput(discount), p_extra: moneyInput(extra), p_mark_ready: markReady });
        if (error) throw new Error(error.message);
      } else if (moneyInput(discount) !== (order.discount ?? 0) || moneyInput(extra) !== (order.extraFee ?? 0)) {
        const { error } = await supabase.rpc('pay_pdv_adjusted', { p_order: order.id, p_method: method, p_discount: moneyInput(discount), p_extra: moneyInput(extra), p_mark_ready: markReady });
        if (error) throw new Error(error.message);
      } else await submitManualPayment(order.id, method, markReady);
      await onPaid(method);
      toast.success(employeeMode ? `Pedido #${order.number} lançado como débito de ${brl(total)}` : markReady ? `Pedido #${order.number} pago e baixado` : `Pedido #${order.number} pago`);
      onClose();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Não foi possível dar baixa. Tente novamente.'); }
    finally { lock.current = false; setBusy(false); }
  }

  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto"><DialogHeader><DialogTitle>Dar baixa · Pedido #{order.number}</DialogTitle></DialogHeader><OrderAttentionBadges createdAt={order.createdAt ?? null} note={order.note} items={(order.items ?? []).map(item => ({ ...item, name: item.name ?? "Item" }))}/><OrderContactInfo phone={order.customerPhone} type={order.type} address={order.delivery?.address} claimedAt={claimedAt} onOpen={onClose}/>{onEdit && <Button variant="outline" disabled={busy} onClick={onEdit}><Pencil size={16} />Editar comanda</Button>}<InvoiceToggle orderId={order.id} invoice={order.invoice} onSaved={onInvoiceSaved} /><OrderAdjustmentFields discount={discount} extra={extra} onDiscount={setDiscount} onExtra={setExtra} subtotal={subtotal} disabled={busy} /><div className="flex items-center justify-between border-y py-4"><span>{employeeMode ? 'Valor para descontar' : 'Valor a receber'}</span><strong className="text-2xl text-primary">{valid ? brl(total) : '—'}</strong></div><label className="space-y-2 text-sm">Forma de pagamento<select aria-label="Forma de pagamento" className="field w-full" value={method} disabled={busy} onChange={e => { setMethod(e.target.value); if (isEmployeeConsumptionMethod(e.target.value)) setSplit(false); }}><option value="">Selecione</option>{methods.filter(m => !isEmployeeConsumptionMethod(m)).map(m => <option key={m} value={m}>{m}</option>)}<option value={EMPLOYEE_CONSUMPTION_METHOD}>{EMPLOYEE_CONSUMPTION_METHOD}</option></select></label>{employeeMode && <EmployeeConsumptionSelect value={employee} onChange={setEmployee} disabled={busy} />}{!employeeMode && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={split} disabled={busy} onChange={e => setSplit(e.target.checked)} />Cliente pagou com duas formas</label>}{split && !employeeMode && <div className="space-y-2 rounded-md border p-3 text-sm"><label className="block space-y-1">Valor pago em {method || '1ª forma'}<input aria-label="Valor da primeira forma" inputMode="decimal" className="field w-full" placeholder="0,00" value={amount1} disabled={busy} onChange={e => setAmount1(e.target.value)} /></label><label className="block space-y-1">Segunda forma<select aria-label="Segunda forma de pagamento" className="field w-full" value={method2} disabled={busy} onChange={e => setMethod2(e.target.value)}><option value="">Selecione</option>{methods.filter(m => m !== method).map(m => <option key={m} value={m}>{m}</option>)}</select></label><div className="flex justify-between"><span>Restante em {method2 || '2ª forma'}</span><strong>{a1 > 0 && a2 > 0 ? brl(a2) : '—'}</strong></div></div>}<div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button><Button disabled={busy || !ready} onClick={() => void confirm()}>{busy ? 'Salvando…' : employeeMode ? 'Lançar para descontar' : markReady ? 'Receber e dar baixa' : 'Confirmar baixa'}</Button></div></DialogContent></Dialog>;
}
