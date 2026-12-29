import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { addressText, DELIVERY_STATUSES, type Delivery, type Courier } from '@/lib/delivery';
import { saoPauloDay } from '@/lib/courier-operations';
import { courierMapColor } from '@/lib/courier-map-color';
import { orderTimeline, paymentHow, type HistoryResult } from '@/lib/order-history';
import { filterOperationHistory, matchingHistoryOrder, operationHistoryDay, operationHistorySummary } from '@/lib/delivery-operation-history';
import { OrderContactInfo } from './OrderContactInfo';
import { OrderTime } from './OrderTime';
const stamp=(time:number|null)=>time===null?'Horário não registrado':new Date(time).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
const labels:Record<string,string>={'Aguardando preparo':'Aguardando','Pronto para entrega':'Prontas','Em rota':'Em rota','Entregue':'Entregues','Cancelado':'Canceladas'};
export function DeliveryOperationHistory({open,onClose,deliveries,couriers}:{open:boolean;onClose:()=>void;deliveries:Delivery[];couriers:Courier[]}){
 const [date,setDate]=useState(saoPauloDay),[status,setStatus]=useState(''),[courier,setCourier]=useState(''),[search,setSearch]=useState(''),[limit,setLimit]=useState(20),[expanded,setExpanded]=useState<string|null>(null);
 const day=operationHistoryDay(deliveries,date);
 const filtered=filterOperationHistory(day,status,courier,search);
 return <Dialog open={open} onOpenChange={value=>{if(!value)onClose();}}>
 <DialogContent className="max-h-[92dvh] w-[calc(100%_-_1rem)] overflow-y-auto sm:max-w-5xl">
 <DialogHeader><DialogTitle>Histórico da operação</DialogTitle><DialogDescription>Entregas do dia selecionado. Abra um pedido para consultar a baixa e os eventos registrados.</DialogDescription></DialogHeader>
 <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{operationHistorySummary(day).map(row=><div key={row.status} className="rounded-lg border bg-card p-2"><span className="block text-xs text-muted-foreground">{labels[row.status]??row.status}</span><b className="text-xl">{row.count}</b></div>)}</div>
 <div className="grid gap-2 sm:grid-cols-4"><label className="text-xs">Data<input aria-label="Data do histórico" type="date" className="field mt-1" value={date} onChange={e=>{setDate(e.target.value);setLimit(20);setExpanded(null);}}/></label><label className="text-xs">Status<select aria-label="Status do histórico" className="field mt-1" value={status} onChange={e=>{setStatus(e.target.value);setLimit(20);}}><option value="">Todos</option>{DELIVERY_STATUSES.map(s=><option key={s}>{s}</option>)}</select></label><label className="text-xs">Entregador<select aria-label="Entregador do histórico" className="field mt-1" value={courier} onChange={e=>{setCourier(e.target.value);setLimit(20);}}><option value="">Todos</option><option value="unassigned">Sem entregador</option>{couriers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label className="text-xs">Buscar<input aria-label="Buscar no histórico" className="field mt-1" placeholder="Pedido, cliente ou telefone" value={search} onChange={e=>{setSearch(e.target.value);setLimit(20);}}/></label></div>
 <div className="space-y-2 pr-1"><p className="text-xs text-muted-foreground">{filtered.length} entrega(s) · data do pedido</p>{filtered.slice(0,limit).map(d=>{const c=couriers.find(c=>c.id===d.courier_id);const selected=expanded===d.id;return <article key={d.id} className="space-y-2 rounded-lg border bg-card p-3" style={{borderLeftWidth:4,borderLeftColor:d.courier_id?courierMapColor(d.courier_id,c?.map_color):'var(--border)'}}>
 <div className="flex flex-wrap items-start justify-between gap-2"><div><b>#{d.number} · {d.customer||'Cliente não informado'}</b><p className="text-xs text-muted-foreground">{addressText(d.address)}</p></div><span className="rounded-full bg-muted px-2 py-1 text-xs">{d.status}</span></div>
 <OrderTime createdAt={d.created_at} compact/><p className="text-sm">Entregador: <b>{c?.name??(d.courier_id?'Cadastro não disponível':'Sem entregador')}</b></p>
 {d.phone&&<OrderContactInfo phone={d.phone}/>}
 <Button size="sm" variant="outline" aria-expanded={selected} onClick={()=>setExpanded(selected?null:d.id)}>{selected?'Ocultar detalhes':'Atendimento, baixas e alterações'}</Button>
 {selected&&<OperationHistoryDetail delivery={d}/>}
 </article>})}{!filtered.length&&<p className="py-6 text-center text-sm text-muted-foreground">Nenhuma entrega encontrada.</p>}{filtered.length>limit&&<Button variant="outline" onClick={()=>setLimit(n=>n+20)}>Mostrar mais</Button>}</div>
 </DialogContent></Dialog>;
}
function OperationHistoryDetail({delivery}:{delivery:Delivery}){
 const query=useQuery({queryKey:['operation-history-detail',delivery.order_id,delivery.number],staleTime:15000,retry:false,queryFn:async()=>{
  const {data,error}=await supabase.rpc('search_pdv_order_history',{p_query:'#'+delivery.number});
  if(error)throw new Error(error.message);
  const result=data as unknown as HistoryResult;
  return matchingHistoryOrder(result?.orders??[],delivery.order_id);
 }});
 if(query.isPending)return <p className="text-sm text-muted-foreground">Consultando registros…</p>;
 if(query.isError)return <p role="alert" className="text-sm text-destructive">Não foi possível consultar os detalhes. <Button size="sm" variant="outline" onClick={()=>void query.refetch()}>Tentar novamente</Button></p>;
 const order=query.data;
 if(!order)return <p className="text-sm text-muted-foreground">Detalhes indisponíveis na busca atual. Nenhum registro de outro pedido será exibido.</p>;
 return <div className="space-y-3 rounded-lg border bg-background p-3">
 <div className="grid gap-2 sm:grid-cols-2"><p className="text-sm">Atendido por: <b>{order.sellerName||'Não registrado'}</b></p><p className="text-sm">Baixa por: <b>{order.payments.length?order.paidByName||order.payments.find(p=>p.byName)?.byName||'Não registrado':'Sem baixa registrada'}</b></p></div>
 {order.payments.map((p,i)=><div key={i} className="rounded-lg border p-2 text-sm"><b>{p.method} · {p.amount.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})}</b><p>{paymentHow(p)} · {p.byName||order.paidByName||'Não registrado'}</p></div>)}
 <details open><summary className="cursor-pointer font-semibold text-sm">Linha do tempo</summary><ol className="mt-2 space-y-2 border-l pl-3">{orderTimeline(order).map((event,i)=><li key={i} className="text-sm"><p className="font-semibold">{event.title}</p><p className="text-xs text-muted-foreground">{stamp(event.at)} · {event.by||'Não registrado'}</p>{event.detail&&<p className="text-xs">{event.detail}</p>}</li>)}</ol></details>
 <p className="text-xs text-muted-foreground">A linha do tempo usa os registros disponíveis (até 40 eventos de entrega retornados pela busca). Correções de endereço e GPS sem evento registrado não aparecem como alterações auditadas.</p>
 </div>;
}
