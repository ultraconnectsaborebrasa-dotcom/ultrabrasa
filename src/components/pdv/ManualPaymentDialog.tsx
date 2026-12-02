import { useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { InvoiceToggle, type OrderInvoice } from './InvoiceToggle';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { submitManualPayment } from '@/lib/manual-payment';
import { brl } from '@/lib/pdv-store';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { OrderAdjustmentFields } from './OrderAdjustmentFields';
import { adjustmentTotal, moneyInput } from '@/lib/order-adjustments';

export function ManualPaymentDialog({order,methods,markReady=false,onClose,onPaid,onEdit,onInvoiceSaved}:{order:{id:string;number:number;total:number;discount?:number;fee?:number;extraFee?:number;serviceAmount?:number;items?:{price:number;qty:number}[];invoice?:OrderInvoice|null|undefined};methods:string[];markReady?:boolean;onClose:()=>void;onPaid:(method:string)=>void|Promise<void>;onEdit?: (()=>void) | undefined;onInvoiceSaved?: (()=>void|Promise<void>) | undefined}) {
 const [method,setMethod]=useState('');const [busy,setBusy]=useState(false);const lock=useRef(false);
 const [discount,setDiscount]=useState(String(order.discount??0));const [extra,setExtra]=useState(String(order.extraFee??0));
 const subtotal=order.items?.reduce((sum,item)=>sum+item.price*item.qty,0)??order.total+(order.discount??0)-(order.fee??0)-(order.serviceAmount??0);
 let total=order.total;let valid=true;try{total=adjustmentTotal(subtotal,(order.fee??0)-(order.extraFee??0),order.serviceAmount??0,moneyInput(discount),moneyInput(extra));}catch{valid=false;}
 async function confirm(){if(lock.current||!method||!valid)return;lock.current=true;setBusy(true);
  try{if(moneyInput(discount)!==(order.discount??0)||moneyInput(extra)!==(order.extraFee??0)){
   const {error}=await supabase.rpc('pay_pdv_adjusted',{p_order:order.id,p_method:method,p_discount:moneyInput(discount),p_extra:moneyInput(extra),p_mark_ready:markReady});if(error)throw new Error(error.message);
  }else await submitManualPayment(order.id,method,markReady);await onPaid(method);toast.success(markReady?`Pedido #${order.number} pago e baixado`:`Pedido #${order.number} pago`);onClose();}
  catch(e){toast.error(e instanceof Error?e.message:(e as {message?:string})?.message??'Não foi possível dar baixa. Tente novamente.');}
  finally{lock.current=false;setBusy(false);}
 }
 return <Dialog open onOpenChange={open=>{if(!open&&!busy)onClose();}}><DialogContent className="max-w-md"><DialogHeader><DialogTitle>Dar baixa · Pedido #{order.number}</DialogTitle></DialogHeader>{onEdit&&<Button variant="outline" disabled={busy} onClick={onEdit}><Pencil size={16}/>Editar comanda</Button>}<InvoiceToggle orderId={order.id} invoice={order.invoice} onSaved={onInvoiceSaved}/><OrderAdjustmentFields discount={discount} extra={extra} onDiscount={setDiscount} onExtra={setExtra} subtotal={subtotal} disabled={busy}/><div className="flex items-center justify-between border-y py-4"><span>Valor a receber</span><strong className="text-2xl text-primary">{valid?brl(total):'—'}</strong></div><label className="space-y-2 text-sm">Forma de pagamento<select aria-label="Forma de pagamento" className="field w-full" value={method} disabled={busy} onChange={e=>setMethod(e.target.value)}><option value="">Selecione</option>{methods.map(m=><option key={m} value={m}>{m}</option>)}</select></label><div className="flex justify-end gap-2"><Button variant="outline" disabled={busy} onClick={onClose}>Voltar</Button><Button disabled={busy||!method||!valid} onClick={()=>void confirm()}>{busy?'Salvando…':markReady?'Receber e dar baixa':'Confirmar baixa'}</Button></div></DialogContent></Dialog>;
}