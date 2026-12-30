import { CashierCurrentShift } from './CashierDailySummary';
import { useDistrictSync } from '@/lib/delivery-district-cloud';
import { FiscalIssuancePanel } from './FiscalIssuancePanel';
import { confirmAction } from '@/lib/confirm-action';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Brand } from './Brand';
import { brl } from '@/lib/pdv-store';
import { toast } from 'sonner';
import { DeliveryFields } from './DeliveryFields';
import { DeliveryBoard } from './DeliveryBoard';
import { emptyDelivery,validateDelivery,deliveryFeeFor } from '@/lib/delivery';
import { normalizePhone } from '@/lib/pdv-customers';
import { ThermalPrinterPanel } from './ThermalPrinterPanel';
import { printOrder, testPrinter, printerPreferences } from '@/services/thermalPrinter';
import type { Order as StoreOrder } from '@/lib/pdv-store';
import { ChefHat, ShoppingBag, CreditCard, Package, Pencil, Printer, FileText } from 'lucide-react';
import { NewOrderAlerts } from './NewOrderAlerts';
import { WhatsAppView } from './WhatsAppView';
import { WhatsAppNotifications } from './WhatsAppNotifications';
import { useWhatsAppConversations } from '@/lib/whatsapp-alerts';
import { MessageCircle } from 'lucide-react';
import { ReceiptReview, ReceiptReviewPanel } from './ReceiptReview';
import { EMPTY_RECEIPTS, usePendingOrderReceipts } from '@/lib/pending-order-receipts';
import { useServerFn } from '@tanstack/react-start';
import { whatsappRequestAction } from '@/lib/whatsapp-attendance.functions';
import {ReceiptRegistration} from './ReceiptRegistration';
import {DeliveryDeparture} from './DeliveryDeparture';
import {CancelOrderButton} from './CancelOrderButton';
import { pendingPayment } from '@/lib/daily-inbox';
import { ManualPaymentDialog } from './ManualPaymentDialog';
import { InvoiceBadge } from './InvoiceToggle';
import { BulkPayDialog } from './BulkPayDialog';
import { isKitchenQueueOrder } from '@/lib/kitchen-queue';
import { kitchenBulkDestination, runKitchenBulkAction } from '@/lib/kitchen-bulk';
import { BulkDeliveryDeparture } from './BulkDeliveryDeparture';
import { autoPrintAcceptedOrder, shouldAutoPrintSubmittedOrder } from '@/lib/kitchen-print';
import { submitCashierEmployeeSale, submitCashierSale, type CashierPayment } from '@/lib/cashier-sale';
import { EMPLOYEE_CONSUMPTION_METHOD, type EmployeeConsumptionSelection } from '@/lib/employee-consumption';
import { canDirectSale } from '@/lib/pdv-sale';
import { initialOrderStatus } from '@/lib/marmita-order';
import { ReceiveAndSendDialog } from './ReceiveAndSendDialog';
import type { WhatsAppManualOrder } from '@/lib/whatsapp-manual-order';
import { WhatsAppOrderConversation } from './WhatsAppOrderConversation';
import { EditOpenOrderDialog } from './EditOpenOrderDialog';
import { canEditOpenOrder } from '@/lib/open-order-edit';
import { OrderAdjustmentFields } from './OrderAdjustmentFields';
import { adjustmentTotal, moneyInput } from '@/lib/order-adjustments';
import { startVisiblePolling } from '@/lib/visible-polling';
import { KitchenNumber } from './KitchenNumber';
import { KitchenShiftControl } from './KitchenShiftControl';
import { kitchenOrderCompare, type KitchenNumbered } from '@/lib/kitchen-number';
import { OrderContactInfo } from './OrderContactInfo';
import { registerWhatsAppOpener } from '@/lib/whatsapp-open';
import { useCustomerPaidClaims } from '@/lib/delivery-payment';
import { OrderAttentionBadges } from './OrderAttentionBadges';
import { OrderHistorySearch } from './OrderHistorySearch';

type Product = {id:string;name:string;category:string;price:number;stock:number|null;active:boolean};
type Item = {uid?:string;name:string;productId?:string;qty:number;price:number;note?:string};
type Order = KitchenNumbered & {id:string;number:number;type:string;tableNumber?:number;customer:string;customerPhone?:string;invoice?:import('./InvoiceToggle').OrderInvoice|null;delivery?:import('@/lib/delivery').DeliveryInput;status:string;kitchenQrReleased?:boolean|null;total:number;createdAt?:number;note?:string;items:Item[];paymentStatus?:string;paidByName?:string|null;hasPayment?:boolean;discount?:number;fee?:number;extraFee?:number;serviceAmount?:number;serviceFee?:boolean};
type CashierData = {products:Product[];orders:Order[];paymentMethods:string[];deliveryFee?:number;serviceFeePct?:number;autoServiceOnTable?:boolean};
type CartItem = {productId:string;qty:number;note:string};
const empty:CashierData={products:[],orders:[],paymentMethods:[]};

export function CashierDesk({name,signOut}:{name:string;signOut:()=>Promise<void>}) {
 useDistrictSync();
 const [data,setData]=useState<CashierData>(empty);
 const [tab,setTab]=useState<'sell'|'kitchen'|'payments'|'products'|'printer'|'routes'|'whatsapp'|'fiscal'>('sell');const [waPhone,setWaPhone]=useState<string|null>(null);const [waOpen,setWaOpen]=useState(0);const paidClaims=useCustomerPaidClaims();
 useEffect(()=>registerWhatsAppOpener(phone=>{setWaPhone(phone);setWaOpen(n=>n+1);setTab('whatsapp');}),[]);const [waLink,setWaLink]=useState<string|null>(null);
 const waConvs=useWhatsAppConversations();
 const waUnread=waConvs.reduce((sum,c)=>sum+(c.unread||0),0);
 const requestFn=useServerFn(whatsappRequestAction);
 const acceptWhatsAppOrder=async(id:string)=>{try{const accepted=await requestFn({data:{id,accept:true}});const status=(accepted as {status?:unknown}|null)?.status;toast.success(status==='pronto'?'Pedido aceito e pronto para entrega':'Pedido aceito e enviado à cozinha');void autoPrintAcceptedOrder(accepted);}catch(e){toast.error(e instanceof Error?e.message:'Falha ao aceitar');throw e;}};
 const [busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<string|null>(null);
 const [receiptOrders,setReceiptOrders]=useState<string[]>([]);
 useEffect(()=>{if(tab!=='kitchen')return;let active=true;const load=async()=>{const r=await supabase.from('payment_receipts').select('order_id').eq('state','review');if(active&&!r.error)setReceiptOrders(r.data.flatMap(x=>x.order_id?[x.order_id]:[]));};const stop=startVisiblePolling(load,4000);return()=>{active=false;stop();};},[tab]);
 const [edit,setEdit]=useState<Product|null>(null);
 const [orderEdit,setOrderEdit]=useState<Order|null>(null);
 const [form,setForm]=useState({name:'',category:'',price:'',stock:''});
 const [cart,setCart]=useState<CartItem[]>([]);
 const [orderType,setOrderType]=useState('Balcão');
 const [tableNumber,setTableNumber]=useState('1');
 const [customer,setCustomer]=useState('');
 const [delivery,setDelivery]=useState(emptyDelivery);
 const [customerPhone,setCustomerPhone]=useState('');
 const [note,setNote]=useState('');
 const [discount,setDiscount]=useState('');const [extra,setExtra]=useState('');
 const [search,setSearch]=useState('');
 const [paymentSearch,setPaymentSearch]=useState('');
 const [addTo,setAddTo]=useState<string|null>(null);
 const [receiveOpen,setReceiveOpen]=useState(false);
 const addOrder=addTo?data.orders.find(o=>o.id===addTo):undefined;
 const readSequence=useRef(0);
 async function refresh():Promise<CashierData|null>{const seq=++readSequence.current;const {data:result,error}=await supabase.rpc('read_pdv_cashier' as never);if(error){if(seq===readSequence.current)toast.error(error.message);return null;}if(seq===readSequence.current)setData(result as unknown as CashierData);return result as unknown as CashierData;}
 async function autoPrintKitchen(fresh:CashierData|null,match:(o:Order)=>boolean){const o=fresh?.orders.find(match);if(o)await printTicket(o,undefined,'kitchen',undefined,true);}
 useEffect(()=>{const stop=startVisiblePolling(refresh,5000);return()=>{readSequence.current++;stop();};},[]);
 const cartTotal=useMemo(()=>cart.reduce((sum,item)=>sum+(data.products.find(p=>p.id===item.productId)?.price??0)*item.qty,0),[cart,data.products]);
 const cartService=orderType==='Mesa'&&(data.autoServiceOnTable??true)?Math.round(cartTotal*(data.serviceFeePct??0))/100:0;
 let adjustedTotal=cartTotal;let validAdjustment=true;try{adjustedTotal=adjustmentTotal(cartTotal,deliveryFeeFor(orderType,delivery,data.deliveryFee??0),cartService,moneyInput(discount),moneyInput(extra));}catch{validAdjustment=false;}
 const cartInitialStatus=initialOrderStatus(cart,data.products);
 const visibleProducts=data.products.filter(p=>p.active&&p.name.toLowerCase().includes(search.toLowerCase()));
 function add(p:Product){setCart(prev=>{const found=prev.find(i=>i.productId===p.id);const qty=(found?.qty??0)+1;if(p.stock!==null&&qty>p.stock){toast.warning('Quantidade maior que o estoque disponível.');return prev;}return found?prev.map(i=>i.productId===p.id?{...i,qty}:i):[...prev,{productId:p.id,qty,note:''}];});}
 function quantity(id:string,delta:number){setCart(prev=>prev.map(i=>i.productId===id?{...i,qty:i.qty+delta}:i).filter(i=>i.qty>0));}
 function buildWhatsAppOrder(order:WhatsAppManualOrder){
  if(addTo||cart.length){toast.warning('Conclua ou cancele o pedido atual antes de montar outro pelo WhatsApp.');return;}
  setCustomer(order.customer);
  setCustomerPhone(order.phone);
  setOrderType(order.type??'Balcão');
  setDelivery(order.delivery??emptyDelivery());
  setNote('');
  setWaLink(order.phone);
  setTab('sell');
  toast.message('Pedido manual aberto. Preencha os dados e escolha os produtos.');
 }
 async function submitSale(paymentMethod?:string,destination:'direct'|'kitchen'='kitchen',payments?:CashierPayment[],employee?:EmployeeConsumptionSelection){
  if(!cart.length)return;
  if(addTo){
   setBusy(true);
   try{
    const {error}=await supabase.rpc('add_pdv_cashier_items' as never,{order_id:addTo,items:cart.map(i=>({productId:i.productId,qty:i.qty,note:i.note}))} as never);
    if(error)throw error;
    toast.success(`Itens adicionados ao pedido #${addOrder?.number??''} e enviados à cozinha`);
    const addedId=addTo;
    setCart([]);setAddTo(null);
    const fresh=await refresh();
    void autoPrintKitchen(fresh,o=>o.id===addedId);
    setTab('kitchen');
   }catch(e){toast.error(e instanceof Error?e.message:'Falha ao adicionar itens');await refresh();}
   finally{setBusy(false);}
   return;
  }
  if(orderType==='Mesa'&&(!Number.isInteger(Number(tableNumber))||Number(tableNumber)<1||Number(tableNumber)>5)){toast.error('Escolha uma mesa de 1 a 5.');return;}
  if(orderType==='Delivery'){
   const error=validateDelivery(delivery);
   if(error){toast.error(error);return;}
  }
  if(!validAdjustment){toast.error('Confira o desconto e o acréscimo.');return;}
  const direct=destination==='direct';
  setBusy(true);
  try{
   const request={id:crypto.randomUUID(),source:'desktop',delivery:orderType==='Delivery'?delivery:undefined,customerPhone:normalizePhone(customerPhone),promotionConsent:false,type:orderType,tableNumber:orderType==='Mesa'?Number(tableNumber):null,customer:customer.trim(),note,discount:moneyInput(discount),extraFee:moneyInput(extra),items:cart.map(i=>({productId:i.productId,qty:i.qty,note:i.note}))};
   const created=employee?await submitCashierEmployeeSale(request,employee.person,employee.entryId):await submitCashierSale(request,paymentMethod,destination,payments);
   const ready=created.status==='pronto';
   toast.success(employee?`Pedido #${created.number} lançado para ${created.employeeName??'o funcionário'} · débito de ${brl(created.total??adjustedTotal)}`:direct?(orderType==='Delivery'?`Pedido #${created.number} pago e pronto para entrega`:`Pedido #${created.number} pago e finalizado`):ready?`Pedido #${created.number} ${paymentMethod?'pago e ':''}pronto${orderType==='Delivery'?' para entrega':''}`:paymentMethod?`Pedido #${created.number} pago e enviado à cozinha`:`Pedido #${created.number} enviado à cozinha`);
   setReceiveOpen(false);
   setCart([]);setCustomer('');setCustomerPhone('');setWaLink(null);setDelivery(emptyDelivery());setNote('');setDiscount('');setExtra('');
   const fresh=await refresh();
   if(direct){
    const paidOrder=fresh?.orders.find(o=>created.id?o.id===created.id:o.number===created.number);
     if(paidOrder)void printTicket(paidOrder,employee?EMPLOYEE_CONSUMPTION_METHOD:paymentMethod,'cashier',payments,true);
    else toast.warning(orderType==='Delivery'?'Pedido pago e pronto para entrega. Abra Rotas para imprimir a comanda.':'Pedido pago e finalizado. Abra Finalizados para imprimir a comanda.');
    setTab(orderType==='Delivery'?'routes':'sell');
   }else{
    setTab(orderType==='Delivery'?'routes':'kitchen');
    if(shouldAutoPrintSubmittedOrder(created.status ?? cartInitialStatus))void autoPrintKitchen(fresh,o=>(created.id?o.id===created.id:o.number===created.number));
   }
  }catch(e){
   toast.error(e instanceof Error?e.message:direct?'Falha ao receber e finalizar pedido. Nenhuma baixa foi concluída.':paymentMethod?'Falha ao receber e enviar pedido. Nenhuma baixa foi concluída.':'Falha ao enviar pedido');
   await refresh();
  }finally{setBusy(false);}
 }
 async function kitchenStatus(id:string,status:'cozinha'|'pronto'|'entregue'|'retirado'){setBusy(true);try{const {error}=await supabase.rpc('advance_pdv_cashier_order' as never,{order_id:id,new_status:status} as never);if(error)throw error;toast.success(status==='pronto'?'Pedido marcado como pronto':status==='entregue'?'Pedido entregue':status==='retirado'?'Pedido retirado':'Pedido atualizado');const fresh=await refresh();if(status==='cozinha')void autoPrintKitchen(fresh,o=>o.id===id);}catch(e){toast.error(e instanceof Error?e.message:'Falha ao atualizar cozinha');await refresh();}finally{setBusy(false);}}
 const [bulkPay,setBulkPay]=useState(false);const [picked,setPicked]=useState<Set<string>>(new Set());
 async function finishAllKitchen(){const list=data.orders.filter(o=>kitchenBulkDestination(o,'finish')!==null);if(!list.length)return;if(!await confirmAction(`Dar baixa (finalizar) em ${list.length} pedido(s) da cozinha? Pagamentos não mudam.`))return;setBusy(true);try{const changed=await runKitchenBulkAction('finish');await refresh();if(changed)toast.success(`${changed} pedido(s) finalizados de uma vez`);else toast.info('Nenhum pedido da cozinha precisava de baixa.');}catch(e){toast.error(e instanceof Error?e.message:'Falha ao finalizar pedidos');await refresh();}finally{setBusy(false);}}
 async function markAllReady(){const list=data.orders.filter(o=>kitchenBulkDestination(o,'ready')!==null);if(!list.length)return;if(!await confirmAction(`Marcar ${list.length} pedido(s) como prontos?`))return;setBusy(true);try{const changed=await runKitchenBulkAction('ready');await refresh();if(changed)toast.success(`${changed} pedido(s) marcados como prontos de uma vez`);else toast.info('Nenhum pedido da cozinha precisava ser atualizado.');}catch(e){toast.error(e instanceof Error?e.message:'Falha ao marcar pedidos como prontos');await refresh();}finally{setBusy(false);}}
 function start(p?:Product){setEdit(p??{id:'',name:'',category:'',price:0,stock:null,active:true});setForm({name:p?.name??'',category:p?.category??'',price:String(p?.price??''),stock:p?.stock===null||p===undefined?'':String(p.stock)});}
 async function save(){setBusy(true);try{const price=Number(form.price.replace(',','.'));const stock=form.stock.trim()===''?null:Number(form.stock);if(!form.name.trim()||!Number.isFinite(price)||price<0||(stock!==null&&(!Number.isInteger(stock)||stock<0))){toast.error('Confira nome, preço e estoque');return;}const {error}=await supabase.rpc('save_pdv_cashier_product' as never,{product_id:edit?.id||null,product_name:form.name,product_category:form.category,product_price:price,product_stock:stock} as never);if(error)throw error;toast.success('Produto salvo');setEdit(null);await refresh();}catch(e){toast.error(e instanceof Error?e.message:'Falha ao salvar');}finally{setBusy(false);}}
 async function findPrinters(){try{await testPrinter();toast.info('Janela de impressão encerrada. Confira o cupom na Epson.');}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível abrir a impressão.');}}
 async function printTicket(o:Order,method?:string,target:'kitchen'|'cashier'='cashier',payments?:CashierPayment[],automatic=false){try{const order={id:o.id,number:o.number,kitchen:o.kitchen,type:o.type,tableNumber:o.tableNumber,customer:o.customer,note:o.note,createdAt:o.createdAt??Date.now(),items:o.items.map(i=>({...i,price:i.price??0})),discount:o.discount??0,fee:o.fee??0,serviceFee:o.serviceFee??false,serviceAmount:o.serviceAmount??0,paymentStatus:method?'pago':o.paymentStatus,paidAt:method?Date.now():undefined,payments:payments??(method?[{method,amount:o.total}]:[])} as unknown as StoreOrder;toast.info(`Imprimindo pedido #${o.number}...`);const destination=await printOrder(order,data.serviceFeePct??0,{manual:true,target,automatic});toast.info(destination==='central'?`Pedido #${o.number} encaminhado à central de impressão`:`Impressão do pedido #${o.number} encerrada; confira o cupom`);}catch(e){toast.error(e instanceof Error?e.message:'Falha ao imprimir');}}
 const cancelButton=(o:Order)=><CancelOrderButton orderId={o.id} number={o.number} hadPayment={o.hasPayment||o.paymentStatus==='pago'} onDone={()=>void refresh()} size="default"/>;
 const [stage,setStage]=useState<'aberta'|'cozinha'|'pronto'|'finalizados'>('cozinha');
 const activeStages=['aberta','cozinha','pronto'];
 const kitchenOrders=data.orders.filter(isKitchenQueueOrder);
 const finalizedToday=data.orders.filter(o=>['entregue','retirado','pago'].includes(o.status));
 const stageOrders=(s:string)=>s==='finalizados'?finalizedToday:activeStages.includes(s)?kitchenOrders.filter(o=>o.status===s):[];
 const stageList:[string,string,number][]=[['aberta','Novos',stageOrders('aberta').length],['cozinha','Cozinha',stageOrders('cozinha').length],['pronto','Prontos',stageOrders('pronto').length],['finalizados','Finalizados',finalizedToday.length]];
 const payable=data.orders.filter(pendingPayment);
 const pendingReceipts=usePendingOrderReceipts(payable.map(o=>o.id),tab==='payments');
 const visiblePayable=payable.filter(o=>`${o.number} ${o.customer} ${o.type} ${o.tableNumber??''}`.toLowerCase().includes(paymentSearch.toLowerCase()));
 const payBadge=(o:Order)=>o.paymentStatus==='pago'||o.hasPayment?<span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-semibold text-success">Pago</span>:receiptOrders.includes(o.id)?<span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-semibold text-warning">Comprovante aguardando conferência</span>:<span className="rounded-full bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">{o.type==='Delivery'?'A receber na entrega':'A receber'} · {brl(o.total)}</span>;
 return <div className="min-h-dvh p-5 space-y-5">
  <header className="flex flex-wrap items-center gap-3 border-b pb-4"><Brand/><div><h1 className="text-xl font-bold">Caixa · Ultrabrasa</h1><p className="text-sm text-muted-foreground">{name} · Acesso limitado</p></div><CashierCurrentShift/><OrderHistorySearch className="ml-auto"/><Button variant="outline" onClick={()=>void signOut()}>Sair</Button></header>
  <div className={tab==='routes'||tab==='whatsapp'?'hidden':''}><WhatsAppNotifications onOpen={phone=>{setWaPhone(phone);setTab('whatsapp');}} onAccept={acceptWhatsAppOrder} productName={id=>data.products.find(p=>p.id===id)?.name??'item'}/>
  <NewOrderAlerts orders={data.orders} ready={data !== empty} onOpen={()=>setTab('kitchen')}/></div>
  <nav className="flex flex-wrap gap-2">
   <Button variant={tab==='sell'?'default':'outline'} onClick={()=>setTab('sell')}><ShoppingBag className="mr-1 h-4 w-4"/>Vender produtos</Button>
   <Button variant={tab==='kitchen'?'default':'outline'} onClick={()=>setTab('kitchen')}><ChefHat className="mr-1 h-4 w-4"/>Cozinha ({kitchenOrders.length})</Button>
   <Button variant={tab==='payments'?'default':'outline'} onClick={()=>setTab('payments')}><CreditCard className="mr-1 h-4 w-4"/>Receber pagamentos</Button>
   <Button variant={tab==='fiscal'?'default':'outline'} onClick={()=>setTab('fiscal')}><FileText className="mr-1 h-4 w-4"/>Notas fiscais</Button>
   <Button variant={tab==='products'?'default':'outline'} onClick={()=>setTab('products')}><Package className="mr-1 h-4 w-4"/>Estoque e produtos</Button><Button variant={tab==='printer'?'default':'outline'} onClick={()=>setTab('printer')}><Printer/>Impressora</Button>
   <Button variant={tab==='routes'?'default':'outline'} onClick={()=>setTab('routes')}>Rotas</Button><Button variant={tab==='whatsapp'?'default':'outline'} onClick={()=>setTab('whatsapp')} className={waUnread>0?'relative border-success text-success':''}><MessageCircle className="mr-1 h-4 w-4"/>WhatsApp{waUnread>0&&<span className="absolute -right-2 -top-2 grid h-6 min-w-6 animate-pulse place-items-center rounded-full bg-destructive px-1 text-xs font-bold text-destructive-foreground shadow-lg ring-2 ring-background">{waUnread>99?'99+':waUnread}</span>}</Button><div className="ml-auto flex flex-wrap items-center gap-2 text-sm"><span className="text-muted-foreground">Epson · impressão pelo sistema</span><Button size="sm" variant="outline" onClick={()=>void findPrinters()}><Printer size={14}/> Testar impressão</Button></div>
  </nav>
  <div className={tab==='whatsapp'?'h-[calc(100dvh-230px)] min-h-[520px]':'hidden'}><WhatsAppView enabled={tab==='whatsapp'} isAdmin={false} openPhone={waPhone} openRequest={waOpen} paidIds={data.orders.filter(o=>o.paymentStatus==='pago'||o.hasPayment).map(o=>o.id)} onBuildOrder={buildWhatsAppOrder}/></div>
  {tab==='sell'&&<div className={waLink?'grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]':''}><section className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]"><div className="space-y-3"><h2 className="text-lg font-bold">Cardápio</h2><input className="field w-full" placeholder="Buscar produto..." value={search} onChange={e=>setSearch(e.target.value)}/><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{visibleProducts.map(p=><button key={p.id} disabled={busy||p.stock===0} onClick={()=>add(p)} className="rounded-xl border p-3 text-left hover:border-primary disabled:opacity-50"><span className="block text-xs text-muted-foreground">{p.category}</span><b className="my-2 block">{p.name}</b><span className="font-mono text-primary">{brl(p.price)}</span><span className="mt-1 block text-xs text-muted-foreground">{p.stock===null?'Sem controle de estoque':`Estoque: ${p.stock}`}</span></button>)}</div></div><aside className="space-y-3 rounded-xl border p-4">{addTo?<div className="space-y-2 rounded-lg border border-primary p-3"><h2 className="text-lg font-bold">Adicionar à comanda #{addOrder?.number}</h2><p className="text-sm text-muted-foreground">{addOrder?.type}{addOrder?.tableNumber?' · Mesa '+addOrder.tableNumber:''}{addOrder?.customer?' · '+addOrder.customer:''}</p><OrderContactInfo phone={addOrder?.customerPhone}/><Button size="sm" variant="outline" onClick={()=>{setAddTo(null);setCart([]);}}>Cancelar adição</Button></div>:<><h2 className="text-lg font-bold">Novo pedido</h2><div className="grid grid-cols-2 gap-2">{['Balcão','Mesa','Retirada','Delivery'].map(t=><Button key={t} size="sm" variant={orderType===t?'default':'outline'} onClick={()=>setOrderType(t)}>{t}</Button>)}</div>{orderType==='Mesa'&&<label className="block text-sm">Mesa<select className="field mt-1 w-full" value={tableNumber} onChange={e=>setTableNumber(e.target.value)}>{[1,2,3,4,5].map(n=><option key={n} value={n}>{n}</option>)}</select></label>}<input className="field w-full" maxLength={120} placeholder="Nome do cliente (opcional)" value={customer} onChange={e=>setCustomer(e.target.value)}/>{orderType!=='Delivery'&&<input className="field mt-2 w-full" inputMode="tel" placeholder="WhatsApp do cliente (opcional)" value={customerPhone} onChange={e=>setCustomerPhone(e.target.value)} onBlur={()=>{if(customerPhone)setCustomerPhone(normalizePhone(customerPhone));}}/>}{orderType==='Delivery'&&<DeliveryFields deliveryFee={data.deliveryFee??0} value={delivery} onChange={setDelivery} phone={customerPhone} onPhoneChange={setCustomerPhone} onCustomerChange={setCustomer}/>}<OrderContactInfo phone={customerPhone}/></>}{cart.length===0?<p className="text-sm text-muted-foreground">Selecione produtos no cardápio.</p>:cart.map(i=>{const p=data.products.find(x=>x.id===i.productId);return <div className="space-y-2 border-b pb-3" key={i.productId}><div className="flex items-center gap-2"><span className="flex-1 text-sm font-medium">{p?.name}</span><Button size="sm" variant="outline" onClick={()=>quantity(i.productId,-1)}>-</Button><span>{i.qty}</span><Button size="sm" variant="outline" onClick={()=>quantity(i.productId,1)} disabled={p?.stock!==null&&p?.stock!==undefined&&i.qty>=p.stock}>+</Button></div><input className="field w-full text-sm" placeholder="Observação do item (opcional)" value={i.note} onChange={e=>setCart(prev=>prev.map(x=>x.productId===i.productId?{...x,note:e.target.value}:x))}/><div className="text-right text-sm">{brl((p?.price??0)*i.qty)}</div></div>})}<textarea className="field w-full" rows={2} maxLength={1000} placeholder="Observações para a cozinha" value={note} onChange={e=>setNote(e.target.value)}/><>{!addTo&&<OrderAdjustmentFields discount={discount} extra={extra} onDiscount={setDiscount} onExtra={setExtra} subtotal={cartTotal} disabled={busy}/>}</><div className="flex justify-between border-t pt-3 font-bold"><span>{addTo?'Total dos itens novos':'Total do pedido'}</span><span>{addTo?brl(cartTotal):validAdjustment?brl(adjustedTotal):'—'}</span></div><Button className="w-full" disabled={busy||!cart.length||(!addTo&&!validAdjustment)} onClick={()=>void submitSale()}><ChefHat className="mr-2 h-4 w-4"/>{addTo?'Adicionar e enviar à cozinha':cartInitialStatus==='pronto'?orderType==='Delivery'?'Deixar pronto para entrega':'Deixar pedido pronto':'Enviar pedido à cozinha'}</Button>{!addTo&&canDirectSale(orderType)&&<Button className="w-full" variant="secondary" disabled={busy||!cart.length||!validAdjustment} onClick={()=>setReceiveOpen(true)}><CreditCard className="mr-2 h-4 w-4"/>Receber</Button>}<p className="text-xs text-muted-foreground">O estoque é atualizado ao registrar o pedido. O total mostrado é somente deste pedido.</p></aside></section>{waLink&&<WhatsAppOrderConversation phone={waLink} onBack={()=>{setWaPhone(waLink);setTab('whatsapp');}} onClose={()=>setWaLink(null)}/>}</div>}
  {tab==='kitchen'&&<section className="space-y-4"><KitchenShiftControl/><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Pedidos</h2><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||!data.orders.some(o=>o.status==='cozinha')} onClick={()=>void markAllReady()}>Marcar todos como prontos ({data.orders.filter(o=>o.status==='cozinha').length})</Button><BulkDeliveryDeparture count={data.orders.filter(o=>kitchenBulkDestination(o,'depart')!==null).length} disabled={busy} onSaved={refresh}/><Button variant="outline" disabled={busy||!kitchenOrders.length} onClick={()=>void finishAllKitchen()}>Dar baixa em todos ({kitchenOrders.length})</Button></div></div><div className="flex flex-wrap gap-2">{stageList.map(([key,label,count])=><Button key={key} variant={stage===key?'default':'outline'} onClick={()=>setStage(key as typeof stage)}>{label} <span className="ml-1 rounded-full bg-background/20 px-2 font-bold">{count}</span></Button>)}</div><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{[...stageOrders(stage)].sort(kitchenOrderCompare).map(o=><article key={o.id} className="space-y-3 rounded-xl border p-4"><KitchenNumber order={o}/><div className="flex items-start justify-between gap-2"><div><b className="text-lg">Pedido #{o.number}</b><p className="text-sm text-muted-foreground">{o.type}{o.tableNumber?' · Mesa '+o.tableNumber:''}</p></div>{payBadge(o)}</div><OrderAttentionBadges createdAt={o.createdAt ?? null} note={o.note} items={o.items}/>{o.paidByName&&<p className="text-xs text-muted-foreground">Baixa por <b className="text-foreground">{o.paidByName}</b></p>}{o.customer&&<p className="text-sm">Cliente: {o.customer}</p>}<OrderContactInfo type={o.type} phone={o.customerPhone} address={o.delivery?.address} claimedAt={paidClaims.get(o.id)}/><ul className="space-y-2">{o.items?.map((i,n)=><li key={n}><b>{i.qty}×</b> {i.name}</li>)}</ul><div className="flex flex-wrap gap-2"><ReceiptRegistration orderId={o.id} onSaved={()=>void refresh()}/>{pendingPayment(o)&&<Button variant="outline" disabled={busy} onClick={()=>setSelected(o.id)}><CreditCard className="mr-2 h-4 w-4"/>Receber pagamento</Button>}<Button variant="outline" onClick={()=>void printTicket(o)}>Imprimir</Button>{canEditOpenOrder(o)&&<Button variant="outline" disabled={busy} onClick={()=>setOrderEdit(o)}><Pencil className="mr-2 h-4 w-4"/>Editar comanda</Button>}{activeStages.includes(o.status)&&<Button variant="outline" disabled={busy} onClick={()=>{setAddTo(o.id);setCart([]);setTab('sell');}}>+ Itens</Button>}{o.status!=='cancelado'&&cancelButton(o)}{o.status==='aberta'&&<Button disabled={busy} className="w-full" onClick={()=>void kitchenStatus(o.id,'cozinha')}>Enviar à cozinha</Button>}{o.status==='cozinha'&&<Button disabled={busy} className="w-full" onClick={()=>void kitchenStatus(o.id,'pronto')}>Marcar como pronto</Button>}{o.status==='pronto'&&o.type==='Delivery'&&<DeliveryDeparture orderId={o.id} onSaved={()=>void refresh()}/>}{o.status==='pronto'&&o.type!=='Delivery'&&<Button disabled={busy} className="w-full" onClick={()=>void kitchenStatus(o.id,'retirado')}>Retirado / servido</Button>}</div></article>)}</div>{!stageOrders(stage).length&&<p className="text-muted-foreground">{stage==='finalizados'?'Nenhum pedido finalizado hoje.':'Nenhum pedido nesta etapa.'}</p>}</section>}
  {tab==='payments'&&<section className="space-y-4"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">Pagamentos pendentes · {payable.length}</h2><div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!visiblePayable.length} onClick={()=>setPicked(p=>p.size===visiblePayable.length&&visiblePayable.every(o=>p.has(o.id))?new Set():new Set(visiblePayable.map(o=>o.id)))}>{picked.size&&visiblePayable.every(o=>picked.has(o.id))?'Desmarcar todos':'Selecionar todos'}</Button><Button disabled={!payable.some(o=>picked.has(o.id))} onClick={()=>setBulkPay(true)}>Dar baixa nos selecionados ({payable.filter(o=>picked.has(o.id)).length})</Button></div></div><div className="flex flex-wrap items-center justify-between gap-3"><input aria-label="Buscar pagamento" className="field w-full sm:max-w-sm" placeholder="Pedido, cliente ou mesa" value={paymentSearch} onChange={e=>setPaymentSearch(e.target.value)}/><strong className="text-primary">{brl(payable.reduce((sum,o)=>sum+o.total,0))} a receber</strong></div>{pendingReceipts.isError&&<p role="status" className="text-sm text-warning">Não foi possível atualizar os comprovantes. <Button size="sm" variant="outline" onClick={()=>void pendingReceipts.refresh()}>Tentar novamente</Button></p>}<div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{visiblePayable.map(o=><article key={o.id} className="rounded-xl border p-4 space-y-3"><div className="flex justify-between"><label className="flex items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-primary" aria-label={`Selecionar pedido ${o.number}`} checked={picked.has(o.id)} onChange={()=>setPicked(p=>{const n=new Set(p);if(n.has(o.id))n.delete(o.id);else n.add(o.id);return n;})}/><b>Pedido #{o.number}</b><InvoiceBadge invoice={o.invoice}/></label><span>{o.type}{o.tableNumber?' '+o.tableNumber:''}</span></div><OrderAttentionBadges createdAt={o.createdAt ?? null} note={o.note} items={o.items}/><p className="text-sm">{o.customer}</p><OrderContactInfo type={o.type} phone={o.customerPhone} address={o.delivery?.address} claimedAt={paidClaims.get(o.id)}/><ul className="text-sm">{o.items?.map((i,n)=><li key={n}>{i.qty}× {i.name}</li>)}</ul><ReceiptReview orderId={o.id} viewOnly shared={{rows:pendingReceipts.byOrder?.get(o.id)??EMPTY_RECEIPTS,refresh:pendingReceipts.refresh}}/><div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"><b className="text-lg">{brl(o.total)}</b><div className="flex flex-wrap gap-2">{canEditOpenOrder(o)&&<Button variant="outline" disabled={busy} onClick={()=>setOrderEdit(o)}><Pencil size={16}/>Editar comanda</Button>}{cancelButton(o)}<Button variant="outline" onClick={()=>void printTicket(o)}>Imprimir</Button><Button onClick={()=>{setSelected(o.id);}}>Dar baixa</Button></div></div></article>)}</div>{!visiblePayable.length&&<p className="text-muted-foreground">Nenhuma comanda aguardando pagamento.</p>}</section>}
  {tab==='fiscal'&&<FiscalIssuancePanel/>}
  {tab==='routes'&&<DeliveryBoard manager onPaymentChanged={async()=>{await refresh();}}/>}
  {tab==='payments'&&<ReceiptReviewPanel className="rounded-lg border p-3" summaryClassName="cursor-pointer text-sm font-semibold" title="Comprovantes sem pedido e histórico"/>}
  {tab==='printer'&&<section className="max-w-2xl space-y-4"><h2 className="text-lg font-bold">Impressora</h2><ThermalPrinterPanel/></section>}
  {tab==='products'&&<section className="space-y-4"><div className="flex items-center justify-between"><h2 className="text-lg font-bold">Estoque e cadastro</h2><Button onClick={()=>start()}>Novo produto</Button></div><div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Produto</th><th>Categoria</th><th>Preço</th><th>Estoque</th><th>Ação</th></tr></thead><tbody>{data.products.map(p=><tr className="border-b" key={p.id}><td className="p-2">{p.name}</td><td>{p.category}</td><td>{brl(p.price)}</td><td>{p.stock??'Sem controle'}</td><td><Button size="sm" variant="outline" onClick={()=>start(p)}>Editar</Button></td></tr>)}</tbody></table></div></section>}
  {bulkPay&&<BulkPayDialog orders={payable.filter(o=>picked.has(o.id))} methods={data.paymentMethods} onClose={()=>setBulkPay(false)} onPaid={()=>{}} onDone={async()=>{setPicked(new Set());await refresh();}}/>}
  {receiveOpen&&canDirectSale(orderType)&&<ReceiveAndSendDialog phone={customerPhone} total={adjustedTotal} methods={data.paymentMethods} busy={busy} delivery={orderType==='Delivery'} onClose={()=>{if(!busy)setReceiveOpen(false);}} onConfirm={async (method,payments,employee)=>{await submitSale(method,'direct',payments,employee);}}/>}
  {orderEdit&&<EditOpenOrderDialog order={orderEdit} products={data.products} serviceFeePct={data.serviceFeePct??0} onClose={()=>setOrderEdit(null)} onSaved={()=>void refresh()}/>}
  {selected&&(()=>{const o=data.orders.find(x=>x.id===selected);return o?<ManualPaymentDialog order={o} claimedAt={paidClaims.get(o.id)} methods={data.paymentMethods} markReady onEdit={canEditOpenOrder(o)?()=>{setSelected(null);setOrderEdit(o);}:undefined} onClose={()=>setSelected(null)} onInvoiceSaved={async()=>{await refresh();}} onPaid={async()=>{await refresh();}}/>:null;})()}
  {edit&&<div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"><div className="w-full max-w-md space-y-3 rounded-xl bg-background p-6"><h2 className="text-xl font-bold">{edit.id?'Editar produto':'Cadastrar produto'}</h2>{(['name','category','price','stock'] as const).map(k=><label key={k} className="block text-sm">{({name:'Nome',category:'Categoria',price:'Preço de venda',stock:'Estoque (vazio = sem controle)'})[k]}<input className="field mt-1 w-full" value={form[k]} onChange={e=>setForm(v=>({...v,[k]:e.target.value}))}/></label>)}<div className="flex justify-end gap-2"><Button variant="outline" onClick={()=>setEdit(null)}>Cancelar</Button><Button disabled={busy} onClick={()=>void save()}>Salvar</Button></div></div></div>}
 </div>;
}
