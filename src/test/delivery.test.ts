import { describe,it,expect } from 'vitest';
import { emptyDelivery,normalizeDeliveryInput,validateDelivery,sortDeliveries,routeTotals,routeMapsLink,isLateDelivery,deliveryFeeFor,canFinishDelivery,partitionDeliveryRoutes,type Delivery,type DeliveryRoute } from '../lib/delivery';
const delivery=(patch:Partial<Delivery>={}):Delivery=>({id:'1',order_id:'o1',number:1,customer:'Cliente',phone:'',address:{...emptyDelivery().address,street:'Rua A',number:'2',neighborhood:'Centro'},created_at:'2026-10-23T12:00:00Z',delivered_at:null,status:'Pronto para entrega',route_id:null,position:0,courier_id:null,total:30,due:30,payment_method:'Pix',change:0,problem:null,items:[],...patch});
describe('delivery rules',()=>{
 it('accepts saved addresses with absent or null optional coordinates',()=>{
  for(const coordinates of [{}, {latitude:null,longitude:null}]){
   const address={...delivery().address,...coordinates};
   if(!('latitude' in coordinates)){Reflect.deleteProperty(address,'latitude');Reflect.deleteProperty(address,'longitude');}
   const input=JSON.parse(JSON.stringify({...emptyDelivery(),address}));
   expect(validateDelivery(input)).toBeNull();
   expect(normalizeDeliveryInput(input).address.latitude).toBe('');
   expect(normalizeDeliveryInput(input).address.longitude).toBe('');
  }
 });
 it('still rejects incomplete or out-of-range supplied coordinates',()=>{
  for(const coordinates of [{latitude:'-16.37',longitude:''},{latitude:'91',longitude:'-39.58'},{latitude:'abc',longitude:'-39.58'}]) expect(validateDelivery({...emptyDelivery(),address:{...delivery().address,...coordinates}})).toBe('Informe latitude e longitude válidas.');
 });

 it('delivery fee defaults to zero and is added only on explicit selection',()=>{expect(deliveryFeeFor('Delivery',emptyDelivery(),5)).toBe(0);expect(deliveryFeeFor('Delivery',{...emptyDelivery(),chargeDeliveryFee:true},5)).toBe(5);expect(deliveryFeeFor('Balcão',{...emptyDelivery(),chargeDeliveryFee:true},5)).toBe(0);});
 it('can finish a delivery before starting the route, but not reopen closed deliveries',()=>{expect(canFinishDelivery('Aguardando preparo')).toBe(true);expect(canFinishDelivery('Pronto para entrega')).toBe(true);expect(canFinishDelivery('Entregue')).toBe(false);expect(canFinishDelivery('Cancelado')).toBe(false);});
 for(const key of ['street','number','neighborhood'] as const)it(`requires ${key}`,()=>{const input={...emptyDelivery(),address:{...delivery().address,[key]:''}};expect(validateDelivery(input)).not.toBeNull();expect(validateDelivery({...input,address:delivery().address})).toBeNull();});
 it('groups by neighborhood then orders street numbers',()=>{const a=delivery({id:'a',address:{...delivery().address,number:'10'}}),b=delivery({id:'b',address:{...delivery().address,number:'2'}}),c=delivery({id:'c',address:{...delivery().address,neighborhood:'Stela Reis'}});expect(sortDeliveries([c,a,b]).map(d=>d.id)).toEqual(['b','a','c']);});
 it('totals only outstanding cash card and pix for the route',()=>{expect(routeTotals([delivery(),delivery({payment_method:'Dinheiro',total:50,due:40}),delivery({payment_method:'Crédito',total:20,due:0})])).toEqual({total:100,pix:30,cash:40,card:0,other:0});});
 it('does not break route totals when closed payment data is hidden from the cashier',()=>{expect(routeTotals([delivery({payment_method:undefined,total:null,due:null})])).toEqual({total:0,pix:0,cash:0,card:0,other:0});});
 it('creates origin stops and destination Maps link',()=>{const url=routeMapsLink([delivery(),delivery({address:{...delivery().address,street:'Rua B'}})],'Loja');expect(url).not.toBeNull();const params=new URL(url??'').searchParams;expect(params.get('origin')).toBe('Loja');expect(params.get('waypoints')).toContain('Rua A');expect(params.get('destination')).toContain('Rua B');});
 it('highlights overdue pending orders only',()=>{const now=new Date('2026-10-23T13:00:00Z').getTime();expect(isLateDelivery(delivery(),45,now)).toBe(true);expect(isLateDelivery(delivery({status:'Entregue'}),45,now)).toBe(false);});
 it('keeps open routes active and preserves delivered routes only in history',()=>{const route=(id:string,created_at:string):DeliveryRoute=>({id,name:id,courier_id:null,created_at,origin:'',distance_meters:null,duration_seconds:null});const routes=[route('open','2026-10-23T10:00:00Z'),route('closed','2026-10-23T11:00:00Z'),route('empty','2026-10-23T12:00:00Z')];const deliveries=[delivery({route_id:'open',status:'Em rota'}),delivery({id:'2',route_id:'closed',status:'Entregue'})];const result=partitionDeliveryRoutes(routes,deliveries);expect(result.active.map(item=>item.id)).toEqual(['open']);expect(result.completed.map(item=>item.id)).toEqual(['empty','closed']);});
});