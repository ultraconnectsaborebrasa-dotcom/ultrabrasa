import { startVisiblePolling } from '@/lib/visible-polling';
import { OrderContactInfo } from './OrderContactInfo';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Brand } from './Brand';
import { TableSelector } from './TableSelector';
import { OperatorHistory } from './OperatorHistory';
import { Checkbox } from '@/components/ui/checkbox';
import { normalizePhone, validateContact } from '@/lib/pdv-customers';
import { WindowMode } from './WindowMode';
import { DeliveryFields } from './DeliveryFields';
import { DeliveryBoard } from './DeliveryBoard';
import { emptyDelivery,validateDelivery,deliveryFeeFor } from '@/lib/delivery';
import { ThermalPrinterPanel } from './ThermalPrinterPanel';
import { printOrder, printerPreferences } from '@/services/thermalPrinter';
import { shouldAutoPrintSubmittedOrder } from '@/lib/kitchen-print';
import type { Order as StoreOrder } from '@/lib/pdv-store';
import { readOperator, submitOperator, emptyOperator, operatorSubtotal, type OperatorData, type OperatorItem } from '@/lib/pdv-operator';
import { tableLabel, validTable } from '@/lib/pdv-tables';
import { initialOrderStatus } from '@/lib/marmita-order';
import { brl, uid } from '@/lib/pdv-store';
import { KitchenNumber } from './KitchenNumber';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { isKitchenQueueOrder } from '@/lib/kitchen-queue';
import { kitchenOrderCompare } from '@/lib/kitchen-number';
import { ChefHat, Check, ShoppingBag, Armchair, Minus, Plus, LogOut, Search, LoaderCircle, RefreshCw, History, Printer } from 'lucide-react';

export function OperatorDesk({ name, signOut }: { name: string; signOut: () => Promise<void> }) {
  const [data,setData]=useState<OperatorData>(emptyOperator);
  const [error,setError]=useState(''); const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(true);
  async function printTicket(o:OperatorData['orders'][number],automatic=false){
    try{
      const order={id:o.id,number:o.number,kitchen:o.kitchen,type:o.type,tableNumber:o.tableNumber,customer:o.customer,note:o.note,createdAt:o.createdAt,items:o.items.map(i=>({productId:'',name:i.name,qty:i.qty,price:i.price??0,note:i.note})),discount:0,fee:0,serviceFee:false,payments:[]} as unknown as StoreOrder;
      toast.info(`Imprimindo pedido #${o.number}...`);
      const destination=await printOrder(order,0,{manual:!automatic,target:'kitchen'});
      toast.info(destination==='central'?`Pedido #${o.number} encaminhado à central`:`Impressão do pedido #${o.number} encerrada; confira o cupom`);
    }catch(e){toast.error(e instanceof Error?e.message:'Falha ao imprimir');}
  }
  const [tab,setTab]=useState<'sell'|'orders'|'history'|'printer'|'routes'>('sell'); const [q,setQ]=useState(''); const [cat,setCat]=useState('Todos');
  const [type,setType]=useState('Mesa'); const [table,setTable]=useState<number>(); const [customer,setCustomer]=useState(''); const [note,setNote]=useState('');
  const [customerPhone,setCustomerPhone]=useState(''); const [promotionConsent,setPromotionConsent]=useState(false);
  const [delivery,setDelivery]=useState(emptyDelivery);
  const [items,setItems]=useState<OperatorItem[]>([]); const [id,setId]=useState(uid);
  const readSequence=useRef(0);
  async function refresh() { const seq=++readSequence.current; try { const fresh=await readOperator();if(seq===readSequence.current){setData(fresh);setError('');}return fresh; } catch(e) { if(seq===readSequence.current)setError(e instanceof Error?e.message:'Sem conexão');return null; } finally { if(seq===readSequence.current)setLoading(false); } }
  useEffect(() => { const stop=startVisiblePolling(refresh,5000);return()=>{readSequence.current++;stop();}; },[]);
  function change(productId:string,delta:number) {
    const p=data.products.find(p => p.id===productId); if(!p)return;
    setItems(prev => { const old=prev.find(i=>i.productId===productId); const qty=(old?.qty??0)+delta; if(p.stock!==null&&qty>p.stock){toast.warning('Quantidade acima do estoque.');return prev;} return qty<=0?prev.filter(i=>i.productId!==productId):old?prev.map(i=>i.productId===productId?{...i,qty}:i):[...prev,{productId,qty,note:''}]; });
  }
  async function send() {
    if(type==='Mesa'&&!validTable(table)){toast.error('Escolha uma das cinco mesas.');return;}
    const contactError=validateContact(customer,customerPhone,promotionConsent);if(contactError){toast.error(contactError);return;}
    if(type==='Delivery'){const error=validateDelivery(delivery);if(error){toast.error(error);return;}}
    setBusy(true);
    try {
      const result=await submitOperator({delivery:type==='Delivery'?delivery:undefined,id,type,tableNumber:type==='Mesa'?table:undefined,customer:customer.trim(),customerPhone:normalizePhone(customerPhone),promotionConsent,note,items,source:window.matchMedia('(max-width: 767px)').matches?'mobile':'desktop'});
      const submittedStatus=result.status??initialOrderStatus(items,data.products);
      const ready=submittedStatus==='pronto';
      toast.success(ready?`Pedido #${result.number} pronto${type==='Delivery'?' para entrega':''}`:`Pedido #${result.number} enviado à cozinha`,{description:type==='Mesa'?`Mesa ${table}`:type});
      setItems([]);setNote('');setCustomer('');setCustomerPhone('');setPromotionConsent(false);setDelivery(emptyDelivery());setId(uid());
      const fresh=await refresh();
      if(shouldAutoPrintSubmittedOrder(submittedStatus)&&printerPreferences.autoPrintEnabled){
        const created=fresh?.orders.find(order=>order.number===result.number);
        if(created)void printTicket(created,true);
      }
      setTab(type==='Delivery'?'routes':'orders');
    }
    catch(e){toast.error(e instanceof Error?e.message:'Não foi possível enviar.');} finally{setBusy(false);}
  }
  const cartTotal=operatorSubtotal(items.map(i=>({qty:i.qty,price:data.products.find(p=>p.id===i.productId)?.price??null})));
  const money=(value:number|null|undefined)=>typeof value==='number'&&Number.isFinite(value)?brl(value):'Indisponível';
  const list=data.products.filter(p=>(cat==='Todos'||p.category===cat)&&p.name.toLowerCase().includes(q.toLowerCase()));
  const preparationOrders=data.orders.filter(o=>isKitchenQueueOrder(o)&&(o.status==='cozinha'||o.status==='pronto'));
  return <div className="flex min-h-dvh flex-col">
    <header className="brand-header flex flex-wrap items-center gap-3 border-b px-4 py-3"><Brand/><div className="min-w-0"><h1 className="text-lg font-bold">Ultraconnect</h1><p className="text-xs text-muted-foreground">{name} · Atendimento</p></div><div className="ml-auto flex items-center gap-2"><WindowMode/><Button variant="ghost" size="icon" title="Sair" aria-label="Sair" onClick={()=>void signOut()}><LogOut/></Button></div></header>
    <div className="flex flex-wrap items-center gap-4 border-b px-4 py-3"><Button variant={tab==='sell'?'default':'ghost'} onClick={()=>setTab('sell')}><ShoppingBag/>Vender</Button><Button variant={tab==='orders'?'default':'ghost'} onClick={()=>setTab('orders')}><ChefHat/>Preparação</Button><Button variant={tab==='history'?'default':'ghost'} onClick={()=>setTab('history')}><History/>Meus atendimentos</Button><Button variant={tab==='printer'?'default':'ghost'} onClick={()=>setTab('printer')}><Printer/>Impressora</Button><Button variant={tab==='routes'?'default':'ghost'} onClick={()=>setTab('routes')}>Rotas</Button><div className="ml-auto flex flex-wrap gap-5 text-sm"><span>Meus pedidos <b className="ml-1 font-mono text-primary">{data.ownOrders}</b></span><span>Minhas vendas concluídas <b className="ml-1 font-mono text-success">{data.ownSales}</b></span></div></div>
    {error&&<div role="alert" className="flex items-center justify-between gap-3 bg-destructive/10 p-3 text-sm text-destructive">{error}<Button variant="outline" onClick={()=>void refresh()}><RefreshCw/>Tentar novamente</Button></div>}
    {loading?<div role="status" className="p-8 text-center">Carregando atendimento…</div>:tab==='sell'?<main className="pdv-view-enter grid flex-1 gap-5 p-4 lg:grid-cols-[minmax(0,1fr)_360px]">
      <section className="min-w-0"><div className="relative"><Search className="absolute left-3 top-3 text-muted-foreground" size={16}/><input aria-label="Buscar produto" className="field pl-9" placeholder="Buscar produto" value={q} onChange={e=>setQ(e.target.value)}/></div><div className="my-4 flex flex-wrap gap-2">{['Todos',...new Set(data.products.map(p=>p.category))].map(c=><Button size="sm" variant={cat===c?'default':'secondary'} key={c} onClick={()=>setCat(c)}>{c}</Button>)}</div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{list.map(p=><Button key={p.id} variant="outline" disabled={p.stock===0||busy} onClick={()=>change(p.id,1)} className="product-choice relative h-36 flex-col items-start justify-between whitespace-normal p-4 text-left"><span className="text-[10px] uppercase text-muted-foreground">{p.category}</span><span className="break-words font-semibold">{p.name}</span><span className="font-mono text-primary">{money(p.price)}</span><span className="text-xs text-muted-foreground">{p.stock===0?'Esgotado':`${items.find(i=>i.productId===p.id)?.qty??0} no pedido`}</span></Button>)}</div></section>
      <aside className="min-w-0 border-l pl-0 lg:pl-5"><h2 className="text-xl font-bold">Novo pedido</h2><div className="mt-4 grid grid-cols-4 gap-1">{['Balcão','Mesa','Retirada','Delivery'].map(t=><Button size="sm" className="px-1" variant={type===t?'default':'ghost'} key={t} onClick={()=>setType(t)}>{t}</Button>)}</div>{type==='Mesa'&&<TableSelector value={table} onChange={setTable}/>}<input aria-label="Cliente" className="field mt-3" placeholder="Nome do cliente (opcional)" maxLength={120} value={customer} onChange={e=>setCustomer(e.target.value)}/><input aria-label="WhatsApp do cliente" type="tel" inputMode="tel" maxLength={25} className="field mt-2" placeholder="WhatsApp com DDD (opcional)" value={customerPhone} onChange={e=>{setCustomerPhone(e.target.value);if(!e.target.value.trim())setPromotionConsent(false);}}/><label className="mt-3 flex items-start gap-2 text-xs text-muted-foreground"><Checkbox aria-label="Cliente autorizou promoções no WhatsApp" checked={promotionConsent} disabled={!customerPhone.trim()} onCheckedChange={v=>setPromotionConsent(v===true)}/>Cliente autorizou receber promoções no WhatsApp</label>{type==='Delivery'&&<DeliveryFields deliveryFee={data.deliveryFee??0} value={delivery} onChange={setDelivery} phone={customerPhone} onCustomerChange={setCustomer}/>}<div className="my-4 space-y-3">{items.map(i=><div className="pdv-item-enter border-b pb-3" key={i.productId}><div className="flex items-center gap-2"><span className="min-w-0 flex-1 text-sm font-semibold">{data.products.find(p=>p.id===i.productId)?.name}</span><Button size="icon" variant="ghost" aria-label="Diminuir quantidade" onClick={()=>change(i.productId,-1)}><Minus/></Button><span className="w-6 text-center font-mono">{i.qty}</span><Button size="icon" variant="ghost" aria-label="Aumentar quantidade" onClick={()=>change(i.productId,1)}><Plus/></Button></div><div className="mt-1 flex justify-between gap-2 text-xs text-muted-foreground"><span>{money(data.products.find(p=>p.id===i.productId)?.price)} / un.</span><span className="font-mono font-semibold text-foreground">Subtotal {money(operatorSubtotal([{price:data.products.find(p=>p.id===i.productId)?.price??null,qty:i.qty}]))}</span></div><input aria-label="Especificação do item" className="field mt-2 text-xs" placeholder="Sem cebola, ao ponto…" value={i.note} onChange={e=>setItems(prev=>prev.map(x=>x.productId===i.productId?{...x,note:e.target.value}:x))}/></div>)}</div><textarea aria-label="Observações para cozinha" className="field h-20" placeholder="Observações para a cozinha" value={note} onChange={e=>setNote(e.target.value)}/><div className="mt-4 flex justify-between border-t pt-4 font-semibold"><span>Total do pedido</span><span className="font-mono text-primary">{money(cartTotal===null?null:cartTotal+deliveryFeeFor(type,delivery,data.deliveryFee??0))}</span></div><Button className="mt-4 h-12 w-full" disabled={busy||!items.length} onClick={()=>void send()}>{busy?<LoaderCircle className="animate-spin"/>:<ChefHat/>}{initialOrderStatus(items,data.products)==='pronto'?type==='Delivery'?'Pronto para entrega':'Deixar pronto':'Enviar à cozinha'}</Button></aside>
    </main>:tab==='routes'?<main className="p-4"><DeliveryBoard/></main>:tab==='history'?<OperatorHistory orders={data.history??[]}/>:tab==='printer'?<main className="pdv-view-enter max-w-2xl p-4"><h2 className="mb-4 text-2xl font-bold">Impressora</h2><ThermalPrinterPanel/></main>:<main className="pdv-view-enter p-4"><div className="mb-5 flex items-center gap-2"><ChefHat className="text-primary"/><h2 className="text-2xl font-bold">Pedidos em preparação</h2></div><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[...preparationOrders].sort(kitchenOrderCompare).map(o=><article key={o.id} className="rounded-lg border bg-card p-4"><KitchenNumber order={o}/><div className="flex justify-between gap-3"><div className="flex items-center gap-2 text-xl font-bold"><Armchair className="text-primary"/>{tableLabel(o)}</div><span className="font-mono text-muted-foreground">#{o.number}</span></div><div className="my-3 flex items-center gap-2 text-sm">{o.status==='cozinha'?<ChefHat size={16} className="text-warning"/>:<Check size={16} className="text-success"/>}<span className={o.status==='cozinha'?'text-warning':'text-success'}>{o.status==='cozinha'?'Em preparação':o.status==='pronto'?'Pronto para servir':'Entregue'}</span>{o.own&&<span className="ml-auto text-xs text-muted-foreground">Meu pedido</span>}</div>{o.customer&&<p className="mb-2 break-words text-sm font-semibold">{o.customer}</p>}{o.own&&<OrderContactInfo phone={o.customerPhone}/>}<p className="mb-3 text-xs text-muted-foreground">{new Date(o.createdAt).toLocaleString('pt-BR')}</p><OrderAttentionBadges createdAt={o.createdAt ?? null} note={o.note} items={o.items} className="mb-3"/><ul className="space-y-2">{o.items.map((i,index)=><li key={index}><b className="text-primary">{i.qty}×</b> {i.name}<div className="flex justify-between gap-2 pl-5 text-xs text-muted-foreground"><span>{money(i.price)} / un.</span><span>Subtotal {money(operatorSubtotal([i]))}</span></div></li>)}</ul><div className="mt-3 flex justify-between border-t pt-3 font-semibold"><span>Total do pedido</span><span className="font-mono text-primary">{money(o.total)}</span></div><Button variant="outline" className="mt-3 w-full" onClick={()=>void printTicket(o)}><Printer size={14}/>Imprimir</Button></article>)}</div>{!preparationOrders.length&&<p className="py-10 text-center text-muted-foreground">Nenhum pedido em andamento.</p>}</main>}
  </div>;
}