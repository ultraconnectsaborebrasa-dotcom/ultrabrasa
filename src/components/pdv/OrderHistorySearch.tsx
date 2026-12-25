import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Ban, ChevronDown, CircleCheck, History, LoaderCircle, Search, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { brl } from '@/lib/pdv-store';
import { HISTORY_STATUS, isPaid, orderTimeline, paymentHow, rankHistoryOrders, sourceLabel, validHistoryQuery, type HistoryOrder, type HistoryResult, type HistoryTone } from '@/lib/order-history';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { OrderContactInfo } from './OrderContactInfo';

const TONE: Record<HistoryTone, string> = { neutral: 'border-border bg-elevated text-foreground', success: 'border-success/40 bg-success/10 text-success', danger: 'border-destructive/40 bg-destructive/10 text-destructive', warning: 'border-warning/40 bg-warning/10 text-warning', info: 'border-order-time/40 bg-order-time/10 text-order-time' };
const DOT: Record<HistoryTone, string> = { neutral: 'bg-muted-foreground', success: 'bg-success', danger: 'bg-destructive', warning: 'bg-warning', info: 'bg-order-time' };
const stamp = (value: number | null) => value === null ? 'Horário não registrado' : new Date(value).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Busca disponível em todas as abas: nome, telefone ou número do pedido, com o histórico completo. */
export function OrderHistorySearch({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  useEffect(() => { const timer = window.setTimeout(() => setQuery(text.trim()), 350); return () => window.clearTimeout(timer); }, [text]);
  const valid = validHistoryQuery(query);
  const search = useQuery({
    queryKey: ['order-history-search', query], enabled: open && valid, staleTime: 15_000, retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_pdv_order_history', { p_query: query });
      if (error) throw new Error(error.message);
      const result = data as unknown as HistoryResult;
      return { total: result.total, orders: rankHistoryOrders(result.orders, query) };
    },
  });
  const orders = search.data?.orders ?? [];
  return <>
    <Button variant="outline" size="sm" className={`gap-1.5 border-primary/50 ${className}`} onClick={() => setOpen(true)}><Search size={15} />Buscar pedido</Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-4 sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><History size={20} className="text-primary" />Buscar pedido e ver histórico</DialogTitle>
          <DialogDescription>Pesquise pelo nome do cliente, telefone ou número do pedido. Mostra quem atendeu, quem deu baixa e como, e quem cancelou.</DialogDescription>
        </DialogHeader>
        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input autoFocus aria-label="Buscar pedido" className="field w-full pl-10 text-base" placeholder="Nome, telefone ou número do pedido" value={text} onChange={event => setText(event.target.value)} />
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
          {!text.trim() && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Digite para pesquisar em todos os pedidos, de qualquer dia: abertos, pagos, entregues e cancelados.</p>}
          {text.trim() && !validHistoryQuery(text) && <p className="text-sm text-muted-foreground">Digite pelo menos 2 letras do nome ou 4 números do telefone.</p>}
          {valid && search.isFetching && !search.data && <p className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircle size={16} className="animate-spin" />Procurando pedidos…</p>}
          {search.isError && <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">Não foi possível buscar agora. {search.error.message}</p>}
          {valid && search.data && <p role="status" className="text-sm font-semibold">{search.data.total === 0 ? 'Nenhum pedido encontrado.' : `${search.data.total} ${search.data.total === 1 ? 'pedido encontrado' : 'pedidos encontrados'}${search.data.total > orders.length ? ` · mostrando os ${orders.length} mais recentes; refine a busca para ver os outros` : ''}`}</p>}
          {valid && orders.map(order => <HistoryCard key={order.id} order={order} initiallyOpen={orders.length === 1} onLeave={() => setOpen(false)} />)}
        </div>
      </DialogContent>
    </Dialog>
  </>;
}

function HistoryCard({ order, initiallyOpen, onLeave }: { order: HistoryOrder; initiallyOpen: boolean; onLeave: () => void }) {
  const [open, setOpen] = useState(initiallyOpen);
  const status = HISTORY_STATUS[order.status] ?? { label: order.status, tone: 'neutral' as const };
  const paid = isPaid(order);
  const subtotal = order.items.reduce((sum, item) => sum + item.price * item.qty, 0);
  const methods = order.payments.map(payment => payment.method).join(' + ');
  return <article aria-label={`Pedido ${order.number}`} className="rounded-xl border bg-card">
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-base font-bold"><span className="font-mono text-primary">#{order.number}</span> · {order.customer || 'Cliente não informado'}</h3>
          <p className="text-xs text-muted-foreground">{stamp(order.createdAt)} · {order.type}{order.tableNumber && order.type === 'Mesa' ? ` ${order.tableNumber}` : ''}{order.kitchenNumber ? ` · Comanda da cozinha ${String(order.kitchenNumber).padStart(2, '0')}` : ''}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${TONE[status.tone]}`}>{status.label}</span>
          {order.status !== 'cancelado' && <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${TONE[paid ? 'success' : 'warning']}`}>{paid ? 'Pago' : 'Pagamento pendente'}</span>}
          <span className="font-mono text-base font-bold">{brl(order.total)}</span>
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <p className="flex items-start gap-2 rounded-lg border bg-background p-2.5 text-sm"><UserRound size={16} className="mt-0.5 shrink-0 text-order-time" /><span className="min-w-0"><span className="block text-xs text-muted-foreground">Atendido por</span><b className="break-words">{order.sellerName || 'Não registrado'}</b></span></p>
        {order.cancel
          ? <p className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-sm"><Ban size={16} className="mt-0.5 shrink-0 text-destructive" /><span className="min-w-0"><span className="block text-xs text-muted-foreground">Cancelado por</span><b className="break-words">{order.cancel.byName || 'Não registrado'}</b><span className="block break-words text-xs">{order.cancel.reason ? `Motivo: ${order.cancel.reason}` : 'Motivo não registrado'}</span></span></p>
          : <p className={`flex items-start gap-2 rounded-lg border p-2.5 text-sm ${order.payments.length ? 'border-success/40 bg-success/10' : 'bg-background'}`}><CircleCheck size={16} className={`mt-0.5 shrink-0 ${order.payments.length ? 'text-success' : 'text-muted-foreground'}`} /><span className="min-w-0"><span className="block text-xs text-muted-foreground">Baixa por</span><b className="break-words">{order.payments.length ? order.paidByName || order.payments.find(payment => payment.byName)?.byName || 'Não registrado' : 'Sem baixa'}</b>{methods && <span className="block break-words text-xs">{methods}</span>}</span></p>}
      </div>
      <OrderContactInfo type={order.type} phone={order.customerPhone} address={order.address} onOpen={onLeave} />
      <Button variant="ghost" size="sm" className="w-full justify-between" aria-expanded={open} onClick={() => setOpen(value => !value)}>{open ? 'Ocultar histórico' : 'Ver histórico completo'}<ChevronDown size={16} className={open ? 'rotate-180 transition-transform' : 'transition-transform'} /></Button>
    </div>
    {open && <div className="space-y-4 border-t p-4 text-sm">
      <OrderAttentionBadges note={order.note} items={order.items} />
      <section aria-label="Itens do pedido"><h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">Itens</h4>
        <ul className="divide-y rounded-lg border">{order.items.map((item, index) => <li key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 p-2.5"><span className="min-w-0 break-words">{item.qty}× {item.name}{item.note && <span className="block text-xs text-warning">Obs.: {item.note}</span>}</span><span className="font-mono">{brl(item.price * item.qty)}</span></li>)}</ul>
        <dl className="mt-2 space-y-1">
          <Line label="Subtotal dos itens" value={brl(subtotal)} />
          {order.discount > 0 && <Line label="Desconto" value={`− ${brl(order.discount)}`} />}
          {order.fee > 0 && <Line label={order.extraFee > 0 ? `Entrega / taxa (inclui acréscimo de ${brl(order.extraFee)})` : 'Entrega / taxa'} value={brl(order.fee)} />}
          {order.serviceAmount > 0 && <Line label="Serviço" value={brl(order.serviceAmount)} />}
          <Line label="Total do pedido" value={brl(order.total)} strong />
          {order.balanceDue > 0 && <Line label="Diferença a receber" value={brl(order.balanceDue)} />}
          {order.refundDue > 0 && <Line label="Devolver ao cliente" value={brl(order.refundDue)} />}
        </dl>
      </section>
      <section aria-label="Pagamentos do pedido"><h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">Baixas e pagamentos</h4>
        {order.payments.length ? <ul className="space-y-2">{order.payments.map((payment, index) => <li key={index} className="rounded-lg border border-success/30 bg-success/5 p-2.5">
          <div className="flex flex-wrap justify-between gap-2"><b>{payment.method}</b><span className="font-mono font-bold">{brl(payment.amount)}</span></div>
          <p className="text-xs">Baixa por <b>{payment.byName || order.paidByName || 'Não registrado'}</b> · {stamp(payment.at ?? order.paidAt)}</p>
          <p className="text-xs text-muted-foreground">{paymentHow(payment)}</p>
        </li>)}</ul> : <p className="text-muted-foreground">Nenhuma baixa registrada.</p>}
        {order.invoiceIssued && <p className="mt-2 text-xs">Nota fiscal emitida{order.invoiceNumber ? ` · nº ${order.invoiceNumber}` : ''}</p>}
      </section>
      {order.delivery && <section aria-label="Entrega do pedido"><h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">Entrega</h4>
        <p>{order.delivery.status === 'Em rota' ? 'Saiu para entrega' : order.delivery.status} · Entregador: <b>{order.delivery.courierName || 'Sem entregador designado'}</b></p>
        {order.delivery.problem && <p className="text-destructive">Ocorrência: {order.delivery.problem}</p>}
      </section>}
      <section aria-label="Linha do tempo do pedido"><h4 className="mb-2 text-xs font-bold uppercase text-muted-foreground">Linha do tempo · {sourceLabel(order.source)}</h4>
        <ol className="space-y-3 border-l-2 border-border pl-4">{orderTimeline(order).map((event, index) => <li key={index} className="relative">
          <span className={`absolute -left-[23px] top-1.5 h-3 w-3 rounded-full ring-2 ring-card ${DOT[event.tone]}`} aria-hidden="true" />
          <p className="font-semibold">{event.title}</p>
          <p className="text-xs text-muted-foreground">{stamp(event.at)}{event.by ? <> · por <b className="text-foreground">{event.by}</b></> : ''}</p>
          {event.detail && <p className="break-words text-xs">{event.detail}</p>}
        </li>)}</ol>
      </section>
    </div>}
  </article>;
}
const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => <div className={`flex justify-between gap-3 ${strong ? 'border-t pt-1 font-bold' : ''}`}><dt>{label}</dt><dd className="font-mono">{value}</dd></div>;
