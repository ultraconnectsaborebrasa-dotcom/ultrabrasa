import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { FileText } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { manageFiscalTest } from '@/lib/fiscal-issuance.functions';
import type { FiscalEnvironment } from '@/lib/fiscal-production';
import { fiscalCandidateSchema, issueLabels } from '@/lib/fiscal-issuance';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InvoiceToggle } from './InvoiceToggle';
import { confirmAction } from '@/lib/confirm-action';

const statusShort: Record<string, string> = { sending: 'enviada', authorized: 'autorizada', rejected: 'rejeitada', uncertain: 'a consultar', cancelled: 'cancelada', denied: 'denegada' };

export function FiscalIssuancePanel() {
  const client = useQueryClient();
  const actionFn = useServerFn(manageFiscalTest);
  const [environment, setEnvironment] = useState<FiscalEnvironment>(2);
  const production = environment===1;
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<{ id: string; number: number } | null>(null);
  const orders = useQuery({ queryKey: ['fiscal-candidates', filter], queryFn: async () => {
    const r = await supabase.rpc('read_fiscal_order_candidates', { p_search: filter });
    if (r.error) throw new Error('Não foi possível consultar os pedidos pagos.');
    return fiscalCandidateSchema.array().parse(r.data);
  } });
  const review = useQuery({ queryKey: ['fiscal-test', selected?.id, environment], enabled: !!selected, retry: false, queryFn: () => actionFn({ data: { orderId: selected!.id, action: 'review', environment } }) });
  const operation = useMutation({ mutationFn: actionFn, onSuccess: async result => {
    if (result.file) {
      const bytes = Uint8Array.from(atob(result.file.base64), c => c.charCodeAt(0));
      const isPdf = new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-';
      const kind = result.file.kind === 'xml' ? 'xml' : isPdf ? 'pdf' : 'html';
      const mime = kind === 'xml' ? 'application/xml' : kind === 'pdf' ? 'application/pdf' : 'text/html';
      const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
      const link = document.createElement('a'); link.href = url; link.download = `nfce-${production ? 'producao' : 'teste'}-${selected?.number ?? ''}.${kind}`;
      link.click(); URL.revokeObjectURL(url);
    } else if (result.errors.length) toast.warning(result.errors.join('\n'));
    else if (result.issue) toast.message(issueLabels[result.issue.status]);
    await client.invalidateQueries({ queryKey: ['fiscal-test'] });
    await client.invalidateQueries({ queryKey: ['fiscal-candidates'] });
  }, onError: e => toast.error(e instanceof Error ? e.message : 'Falha na operação fiscal.') });
  const issue = review.data?.issue;
  const invoice = review.data && 'orderInvoice' in review.data ? review.data.orderInvoice : null;
  const combos = review.data && 'combos' in review.data ? review.data.combos ?? [] : [];
  const productionIssuer = review.data && 'productionIssuer' in review.data ? review.data.productionIssuer : null;
  const hasCardPayment = review.data && 'hasCardPayment' in review.data && review.data.hasCardPayment;
  async function send() {
    if (!selected) return;
    const description = production
      ? `Emitir NFC-e REAL para o pedido #${selected.number}, CNPJ emitente ${productionIssuer ?? 'não confirmado'}? Confirme que é uma venda efetiva de hoje, a empresa e o CSC de produção estão corretos no Brasil NFe e não existe nota fiscal emitida fora deste PDV. A autorização gera documento com valor fiscal.`
      : `Emitir uma NFC-e de TESTE para o pedido #${selected.number}? Sem valor fiscal.`;
    if (!await confirmAction(description + (production && hasCardPayment ? ' Confirme também que o cartão foi recebido em maquininha separada, sem integração TEF; se foi integrado, não transmita neste fluxo.' : '') + (combos.length ? ' Confirme que os componentes exibidos (incluindo Guaraná 350 ml quando aplicável) foram realmente entregues.' : ''), production ? 'Emitir nota real' : 'Emitir teste')) return;
    operation.mutate({ data: { orderId: selected.id, action: 'send', environment, confirmation: production ? 'EMITIR PRODUÇÃO' : 'EMITIR TESTE' } });
  }
  return <section aria-label="Notas fiscais" className="space-y-4">
    <div className="rounded-xl border bg-muted p-4"><h2 className="flex items-center gap-2 text-lg font-bold"><FileText size={20} />Notas fiscais · Brasil NFe</h2><div className="mt-3 flex flex-wrap gap-2"><Button variant={production ? 'outline' : 'default'} disabled={operation.isPending || !!selected} onClick={() => setEnvironment(2)}>Homologação</Button><Button variant={production ? 'default' : 'outline'} disabled={operation.isPending || !!selected} onClick={() => setEnvironment(1)}>Produção</Button></div><p className="mt-2 text-sm font-semibold text-warning">{production ? 'Produção · documento com valor fiscal' : 'Homologação · sem valor fiscal'}</p><ol className="mt-3 grid gap-2 text-sm sm:grid-cols-3"><li className="rounded-lg border bg-background p-3"><b>1.</b> Escolha um pedido pago abaixo.</li><li className="rounded-lg border bg-background p-3"><b>2.</b> Marque <b>Com nota</b> e informe o CPF, se o cliente pedir.</li><li className="rounded-lg border bg-background p-3"><b>3.</b> Toque em <b>{production ? 'Emitir NFC-e em produção' : 'Emitir NFC-e de teste'}</b> e baixe a nota.</li></ol><p className="mt-2 text-sm text-muted-foreground">{production ? 'Emissão manual de vendas reais de hoje. Para liberar a transmissão, é indispensável uma NFC-e de homologação autorizada neste PDV e confirmada pelo token atual.' : 'Selecione um pedido pago, confira o cadastro fiscal e emita uma nota de teste.'}</p></div>
    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); setFilter(search.trim()); }}><input aria-label="Buscar pedido para nota fiscal" className="field min-w-0 flex-1" placeholder="Número do pedido ou cliente" value={search} onChange={e => setSearch(e.target.value)} maxLength={80} /><Button type="submit" variant="outline">Buscar</Button></form>
    <p className="text-xs text-muted-foreground">Até 30 pedidos pagos mais recentes. Use a busca para localizar um pedido.</p>
    {orders.isPending && <p role="status">Carregando pedidos…</p>}{orders.error && <p role="alert">{orders.error.message}</p>}
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{orders.data?.map(o => <article key={o.id} className="space-y-3 rounded-xl border p-4"><div className="flex justify-between gap-2"><strong>Pedido #{o.number}</strong><span className="text-xs text-success">Pago</span></div><div className="flex flex-wrap gap-1 text-xs font-semibold">{o.requested&&<span className="rounded-full bg-warning/15 px-2 py-0.5 text-warning">Com nota</span>}{o.test&&<span className="rounded-full bg-muted px-2 py-0.5">Teste: {statusShort[o.test]??o.test}</span>}{o.prod&&<span className="rounded-full bg-success/15 px-2 py-0.5 text-success">Nota real: {statusShort[o.prod]??o.prod}</span>}</div><p className="break-words text-sm">{o.customer || 'Consumidor'}</p><p className="text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleString('pt-BR')}</p><Button className="w-full" variant={(production?o.prod:o.test)?'outline':'default'} onClick={() => setSelected({ id: o.id, number: o.number })}>{(production?o.prod:o.test)?'Ver nota':'Emitir nota'}</Button></article>)}</div>
    {orders.data?.length === 0 && <p>Nenhum pedido pago encontrado.</p>}
    <Dialog open={!!selected} onOpenChange={open => { if (!open && !operation.isPending) setSelected(null); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>{production ? 'Nota fiscal em produção' : 'Nota fiscal de teste'} · Pedido #{selected?.number}</DialogTitle></DialogHeader>
      <p className="rounded-lg bg-warning/10 p-3 text-sm font-semibold text-warning">{production ? 'Atenção: a autorização em produção tem validade fiscal. Confira a venda efetiva e não reemita documentos.' : 'Somente homologação. Esta nota não tem valor fiscal e não marca o pedido como emitido em produção.'}</p>
      {review.isPending && <p role="status">Conferindo pedido e cadastro fiscal…</p>}{review.error && <p role="alert" className="text-sm text-destructive">{review.error.message}</p>}
      {review.data && <>{production && productionIssuer && <p className="text-sm">Emitente confirmado na homologação: <strong>{productionIssuer}</strong></p>}{!issue && <InvoiceToggle key={selected?.id} orderId={selected!.id} invoice={invoice ? { requested: invoice.requested ?? false, document: invoice.document ?? '', issued: invoice.issued ?? false } : null} onSaved={async () => { await client.invalidateQueries({ queryKey: ['fiscal-test', selected?.id, environment] }); }} />}
        {!issue && combos.length > 0 && <div className="rounded-lg border p-3 space-y-2"><p className="font-semibold text-sm">Composição fiscal dos combos</p>{combos.map((combo, index) => <div className="text-xs space-y-1" key={index}><p className="font-medium">{combo.name}</p>{combo.components.map((part, p) => <p key={p}>{part.qty} × {part.name} — {part.total.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</p>)}</div>)}<p className="text-xs text-muted-foreground">Confirme que os itens correspondem à venda efetiva. Os valores são rateados sem alterar o total cobrado.</p></div>}
        {review.data.errors.map(error => <p role="alert" className="text-sm text-destructive" key={error}>{error}</p>)}
        {!issue && <><p className="text-xs text-muted-foreground">O emissor aceita CSOSN 102, 103, 300, 400 ou 500 (revenda 5405 com CEST), e PIS/COFINS 04, 06, 07, 08, 09 ou 99 do Simples Nacional. Os códigos vêm do cadastro validado. Confira o XML e os códigos antes da emissão.</p><Button className="w-full" disabled={operation.isPending || review.isFetching || review.data.errors.length > 0 || !invoice?.requested || invoice?.issued} onClick={() => void send()}>{operation.isPending ? 'Transmitindo…' : production ? 'Emitir NFC-e em produção' : 'Emitir NFC-e de teste'}</Button></>}
        {issue && <div className="space-y-3 rounded-lg border p-3"><p className="font-semibold">{issueLabels[issue.status]}</p><p className="text-sm">{issue.message}</p>{issue.number && <p className="text-sm">Número fiscal: {issue.number}</p>}{issue.access_key && <p className="break-all text-xs">Chave: {issue.access_key}</p>}{issue.protocol && <p className="break-all text-xs">Protocolo: {issue.protocol}</p>}{issue.sefaz_code !== null && <p className="text-xs">Código SEFAZ: {issue.sefaz_code}</p>}<p className="text-xs text-muted-foreground">Sem reenvio automático. Se houver dúvida, consulte o resultado ou confira no Brasil NFe.</p><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={operation.isPending} onClick={() => operation.mutate({ data: { orderId: selected!.id, action: 'consult', environment } })}>Consultar resultado</Button>{issue.status === 'authorized' && <><Button variant="outline" disabled={operation.isPending} onClick={() => operation.mutate({ data: { orderId: selected!.id, action: 'xml', environment } })}>Baixar XML</Button><Button variant="outline" disabled={operation.isPending} onClick={() => operation.mutate({ data: { orderId: selected!.id, action: 'document', environment } })}>Baixar DANFE</Button></>}</div></div>}
      </>}
    </DialogContent></Dialog>
  </section>;
}

