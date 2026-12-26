import { describe,it,expect } from 'vitest';
import { formatDeliveryTicket, formatRouteSheet } from '../services/thermalPrinter';
import { emptyDelivery, type Delivery } from '../lib/delivery';
const delivery=(patch:Partial<Delivery>={}):Delivery=>({id:'1',order_id:'o1',number:7,customer:'Maria',phone:'5573999998888',address:{...emptyDelivery().address,street:'Rua das Palmeiras',number:'123',neighborhood:'Centro',reference:'Portao azul'},created_at:'2026-10-25T12:00:00Z',delivered_at:null,status:'Pronto para entrega',route_id:null,position:0,courier_id:null,total:45,due:45,payment_method:'Dinheiro',change:50,problem:null,items:[{name:'Espeto de carne com legumes',qty:2,note:'Sem cebola'}],...patch});
describe('delivery print ticket',()=>{
 it('prints district and full delivery address with reference',()=>{const t=formatDeliveryTicket(delivery());expect(t).toContain('DISTRITO: 01 - Centro');expect(t).toContain('Rua das Palmeiras');expect(t).toContain('Centro');expect(t).toContain('REF: Portao azul');expect(t).toContain('ENTREGAR EM:');});
 it('prints separate destination fields for maximum readability',()=>{
  const d=delivery({address:{...delivery().address,complement:'Casa 2',postalCode:'45820-000'}});
  for(const width of [28,42] as const) {
   const t=formatDeliveryTicket(d,width);
   for(const field of ['Rua das Palmeiras, 123','BAIRRO: Centro','COMPL.: Casa 2','CIDADE: Eunapolis - BA','CEP: 45820-000','REF: Portao azul']) expect(t).toContain(field);
   expect(t.split('\n').every(l=>l.length<=width)).toBe(true);
  }
 });
 it('marks an unknown neighborhood as district to confirm',()=>{const t=formatDeliveryTicket(delivery({address:{...delivery().address,neighborhood:'Local novo'}}));expect(t).toContain('DISTRITO: A confirmar');});
 it('never exceeds the 58mm line width',()=>{for(const l of formatDeliveryTicket(delivery()).split('\n'))expect(l.length).toBeLessThanOrEqual(28);});
 it('shows payment, amount to collect and change',()=>{const t=formatDeliveryTicket(delivery());expect(t).toContain('Dinheiro');expect(t).toContain('A RECEBER:');expect(t).toContain('TROCO PARA:');});
});
describe('route sheet print',()=>{
 it('lists every stop in order with full address and total to collect',()=>{
  const t=formatRouteSheet({name:'Rota Centro',courier:'João'},[delivery({number:7,position:1}),delivery({number:8,position:2,phone:'5573888887777'})]);
  expect(t).toContain('ROTA');expect(t).toContain('Rota Centro');expect(t).toContain('ENTREGADOR: Joao');
  expect(t).toContain('#7');expect(t).toContain('#8');
  expect(t).toContain('DISTRITO: 01 - Centro');expect(t).toContain('Rua das Palmeiras');expect(t).toContain('WHATSAPP: 5573888887777');
  expect(t).toContain('TOTAL A RECEBER:');expect(t).toContain('90,00');
 });
 it('never exceeds the 58mm line width',()=>{for(const l of formatRouteSheet({name:'Rota Centro',courier:'João'},[delivery()]).split('\n'))expect(l.length).toBeLessThanOrEqual(28);});
});
