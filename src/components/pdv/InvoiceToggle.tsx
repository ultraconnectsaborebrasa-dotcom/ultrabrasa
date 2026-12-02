import { useState } from 'react';
import { toast } from 'sonner';
import { FileText } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';

export type OrderInvoice = { requested?: boolean; document?: string; issued?: boolean; number?: string };

export function InvoiceToggle({ orderId, invoice, onSaved }: { orderId: string; invoice?: OrderInvoice | null | undefined; onSaved?: (() => void | Promise<void>) | undefined }) {
  const [requested, setRequested] = useState(!!invoice?.requested);
  const [document, setDocument] = useState(invoice?.document ?? '');
  const [issued, setIssued] = useState(!!invoice?.issued);
  const [number, setNumber] = useState(invoice?.number ?? '');
  const [busy, setBusy] = useState(false);
  async function save(next: OrderInvoice) {
    setBusy(true);
    try {
      const { error } = await supabase.rpc('set_pdv_order_invoice' as never, { order_id: orderId, invoice: next } as never);
      if (error) throw new Error(error.message);
      toast.success(next.requested ? (next.issued ? 'Nota fiscal marcada como emitida' : 'Pedido marcado com nota fiscal') : 'Pedido sem nota fiscal');
      await onSaved?.();
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Falha ao salvar nota fiscal'); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2 rounded-lg border p-3 text-sm">
    <div className="flex items-center justify-between gap-2">
      <span className="flex items-center gap-2 font-medium"><FileText size={16} />Nota fiscal</span>
      <div className="flex gap-1">
        <Button size="sm" variant={!requested ? 'default' : 'outline'} disabled={busy} onClick={() => { setRequested(false); setIssued(false); void save({ requested: false }); }}>Sem nota</Button>
        <Button size="sm" variant={requested ? 'default' : 'outline'} disabled={busy} onClick={() => { setRequested(true); void save({ requested: true, document, issued, number }); }}>Com nota</Button>
      </div>
    </div>
    {requested && <div className="space-y-2">
      <input aria-label="CPF ou CNPJ na nota" className="field w-full" inputMode="numeric" maxLength={18} placeholder="CPF ou CNPJ na nota (opcional)" value={document} disabled={busy} onChange={e => setDocument(e.target.value)} onBlur={() => { if (document.replace(/\D/g, '') !== (invoice?.document ?? '')) void save({ requested: true, document, issued, number }); }} />
      <label className="flex items-center gap-2"><input type="checkbox" checked={issued} disabled={busy} onChange={e => { setIssued(e.target.checked); void save({ requested: true, document, issued: e.target.checked, number }); }} />Nota já emitida</label>
      {issued && <input aria-label="Número da nota" className="field w-full" maxLength={40} placeholder="Número da nota (opcional)" value={number} disabled={busy} onChange={e => setNumber(e.target.value)} onBlur={() => { if (number.trim() !== (invoice?.number ?? '')) void save({ requested: true, document, issued: true, number }); }} />}
    </div>}
  </div>;
}

export function InvoiceBadge({ invoice }: { invoice?: OrderInvoice | null | undefined }) {
  if (!invoice?.requested) return null;
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${invoice.issued ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>{invoice.issued ? 'NF emitida' : 'Com nota fiscal'}</span>;
}
