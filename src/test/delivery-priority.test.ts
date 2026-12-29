import { describe, expect, it } from 'vitest';
import { emptyDelivery, type Delivery } from '@/lib/delivery';
import { deliveryQueueCounts, matchesDeliveryQueue, prioritizeDeliveryAttention } from '@/lib/delivery-priority';
const now = Date.parse('2026-12-29T15:00:00Z');
function d(id: string, age: number, extra: Partial<Delivery> = {}): Delivery {
  return { id, order_id:id, number:1,customer:id,phone:'',created_at:new Date(now-age*60000).toISOString(),delivered_at:null,address:emptyDelivery().address,status:'Pronto para entrega',route_id:null,position:0,courier_id:null,total:null,due:null,payment_method:'Pix',change:null,problem:null,items:[{name:'Marmita',qty:2}],...extra };
}
describe('indicadores operacionais e urgência',()=>{
  it('conta somente prontos sem designação e soma quantidades, não pedidos',()=>{
    const deliveries=[d('ready',30),d('urgent',61,{urgent_at:new Date(now).toISOString(),items:[{name:'Marmita',qty:3},{name:'Refri',qty:2}]}),d('assigned',20,{route_id:'r',courier_id:'c'}),d('moving',60,{status:'Em rota',route_id:'r'}),d('waiting',61,{status:'Aguardando preparo'}),d('closed',99,{status:'Entregue'}),d('cancelled',99,{status:'Cancelado'})];
    expect(deliveryQueueCounts(deliveries,now)).toEqual({ready:2,marmitas:5,moving:1,waiting:1,late:2});
    expect(deliveries.filter(row=>matchesDeliveryQueue(row,'late',now)).map(row=>row.id)).toEqual(['urgent','waiting']);
    expect(deliveries.filter(row=>matchesDeliveryQueue(row,'ready',now)).map(row=>row.id)).toEqual(['ready','urgent']);
  });
  it('prioriza somente a lista de atenção sem alterar a sequência recebida',()=>{
    const rows=[d('a',40),d('b',30,{urgent_at:new Date(now).toISOString()}),d('c',10)];
    expect(prioritizeDeliveryAttention(rows).map(row=>row.id)).toEqual(['b','a','c']);
    expect(rows.map(row=>row.id)).toEqual(['a','b','c']);
  });
});
