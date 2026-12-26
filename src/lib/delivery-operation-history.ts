import { DELIVERY_STATUSES, type Delivery } from './delivery';
import type { HistoryOrder } from './order-history';
import { saoPauloDay } from './courier-operations';
const normalize=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function operationHistoryDay(deliveries:Delivery[],day:string){
 return deliveries.filter(d=>Number.isFinite(Date.parse(d.created_at))&&saoPauloDay(new Date(d.created_at))===day);
}
export function operationHistorySummary(deliveries:Delivery[]){
 return DELIVERY_STATUSES.map(status=>({status,count:deliveries.filter(d=>d.status===status).length}));
}
export function filterOperationHistory(deliveries:Delivery[],status:string,courier:string,query:string){
 const q=normalize(query).replace(/^#/,'');const digits=q.replace(/\D/g,'');
 return deliveries.filter(d=>(!status||d.status===status)&&(!courier||(courier==='unassigned'?!d.courier_id:d.courier_id===courier))&&(!q||normalize(d.customer).includes(q)||String(d.number).includes(q)||(digits.length>0&&/^[\d\s()+-]+$/.test(q)&&(d.phone??'').replace(/\D/g,'').includes(digits)))).sort((a,b)=>b.created_at.localeCompare(a.created_at));
}
/** The existing RPC can return repeated order numbers. Never display a different order's private details. */
export function matchingHistoryOrder(orders:HistoryOrder[],id:string){return orders.find(o=>o.id===id)??null;}
