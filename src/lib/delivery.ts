import type { KitchenNumbered } from './kitchen-number';
export type DeliveryAddress = { label: string; street: string; number: string; neighborhood: string; city: string; state: string; postalCode: string; complement: string; reference: string; latitude: string; longitude: string };
export type DeliveryInput = { address: DeliveryAddress; paymentMethod: string; cashFor: string; chargeDeliveryFee?: boolean };
export const emptyAddress = (): DeliveryAddress => ({label:'Casa',street:'',number:'',neighborhood:'',city:'Eunápolis',state:'BA',postalCode:'',complement:'',reference:'',latitude:'',longitude:''});
export const emptyDelivery = (): DeliveryInput => ({address:emptyAddress(),paymentMethod:'Pix',cashFor:'',chargeDeliveryFee:false});
export function normalizeDeliveryInput(input: DeliveryInput | undefined): DeliveryInput {
  const defaults = emptyDelivery();
  return { ...defaults, ...input, address: Object.fromEntries(Object.entries({ ...defaults.address, ...input?.address }).map(([key, value]) => [key, value == null ? defaults.address[key as keyof DeliveryAddress] : String(value)])) as DeliveryAddress, cashFor: String(input?.cashFor ?? '') };
}
export const deliveryFeeFor = (type:string,input:DeliveryInput|undefined,configured:number) => type==='Delivery'&&input?.chargeDeliveryFee===true?configured:0;
export const canFinishDelivery = (status:DeliveryStatus) => !['Entregue','Cancelado'].includes(status);
export const DELIVERY_STATUSES = ['Aguardando preparo','Pronto para entrega','Em rota','Entregue','Cancelado'] as const;
export type DeliveryStatus = typeof DELIVERY_STATUSES[number];
export type Delivery = KitchenNumbered & { id:string; order_id:string; number:number; customer:string; phone:string; address:DeliveryAddress; created_at:string; delivered_at:string|null; urgent_at?:string|null; urgent_by?:string|null; departed_at?:string|null; arrived_at?:string|null; order_status?:string; note?:string; payment_status?:string; status:DeliveryStatus; route_id:string|null; position:number; courier_sequence?:number|null; courier_id:string|null; total:number|null; due:number|null; payment_method:string|undefined; change:number|null; problem:string|null; items:{productId?:string;name:string;qty:number;note?:string}[] };
export type CourierOperationalStatus = 'available'|'unavailable'|'returning';
export type Courier = {id:string;name:string;phone:string;user_id:string|null;active:boolean;map_color?:string|null;open_shift?:boolean;deleted_at?:string|null;deleted_by?:string|null;initial_quantity?:number|null;remaining_quantity?:number|null;reserved_quantity?:number|null;available_quantity?:number|null;stock_updated_at?:string|null;operational_status?:CourierOperationalStatus;status_updated_at?:string|null;product_id?:string|null;product_name?:string|null;journey_id?:string|null;journey_status?:'on_route'|'empty'|'returned'|null};
export const canReceiveCourierAssignments = (courier:Pick<Courier,'active'|'deleted_at'>) => courier.active && !courier.deleted_at;
export const isCourierAvailable = (courier:Pick<Courier,'operational_status'|'open_shift'>) => courier.open_shift!==false && (courier.operational_status??'available')==='available';
export const filterCouriersByAvailability = (couriers:Courier[],showUnavailable=false) => couriers.filter(courier=>showUnavailable||isCourierAvailable(courier));
export const directoryCouriers = (couriers:Courier[],showInactive=false) => couriers.filter(courier=>!courier.deleted_at&&(showInactive||courier.active));
export type MarmitaProduct = {id:string;name:string};
export type DeliveryRoute = {id:string;name:string;courier_id:string|null;created_at:string;origin:string;distance_meters:number|null;duration_seconds:number|null};
export const deliveryMarmitaQuantity = (delivery:Pick<Delivery,'items'>) => delivery.items.reduce((total,item)=>total+(/marmita/i.test(item.name)?Math.max(0,Number(item.qty)||0):0),0);
export function courierMarmitaStock(courier:Courier|null|undefined,deliveries:Delivery[],excludeRouteId?:string|null) {
  const reserved=deliveries.filter(delivery=>delivery.courier_id===courier?.id&&canFinishDelivery(delivery.status)&&(!excludeRouteId||delivery.route_id!==excludeRouteId)).reduce((total,delivery)=>total+deliveryMarmitaQuantity(delivery),0);
  const remaining=courier?.remaining_quantity??null;
  return {initial:courier?.initial_quantity??null,remaining,reserved,available:remaining===null?null:remaining-reserved};
}
export function marmitaSelectionError(courier:Courier|null|undefined,deliveries:Delivery[],selected:Delivery[],excludeRouteId?:string|null):string|null {
  if(!courier)return null;
  if(courier.open_shift===false)return 'Este entregador precisa bater o ponto de entrada antes de receber entregas.';
  const required=selected.reduce((total,delivery)=>total+deliveryMarmitaQuantity(delivery),0);
  if(courier.operational_status&&courier.operational_status!=='available')return 'Este entregador não está disponível para novas atribuições.';
  if(!required)return null;
  const stock=courierMarmitaStock(courier,deliveries,excludeRouteId);
  if(stock.available===null)return 'Registre a carga de marmitas deste entregador antes de salvar a rota.';
  if(required>stock.available)return `Marmitas insuficientes: ${Math.max(0,stock.available)} disponível(is) e ${required} selecionada(s).`;
  if(courier.product_id||courier.product_name){
    const incompatible=selected.some(delivery=>delivery.items.some(item=>/marmita/i.test(item.name)&&(item.productId&&courier.product_id?item.productId!==courier.product_id:item.name.trim().toLocaleLowerCase('pt-BR')!==courier.product_name?.trim().toLocaleLowerCase('pt-BR'))));
    if(incompatible)return `A carga atual de ${courier.product_name??'marmitas'} não é compatível com este pedido.`;
  }
  return null;
}
export function validateDelivery(input:DeliveryInput|undefined):string|null {
  if(!input?.address.neighborhood.trim()||!input.address.street.trim()||!input.address.number.trim())return 'Informe bairro, rua e número para entrega.';
  const a=input.address;
  const latitude=String(a.latitude??'').trim();const longitude=String(a.longitude??'').trim();
  if((latitude!==''||longitude!=='')&&(!latitude||!longitude||!Number.isFinite(Number(latitude))||!Number.isFinite(Number(longitude))||Math.abs(Number(latitude))>90||Math.abs(Number(longitude))>180))return 'Informe latitude e longitude válidas.';
  if(input.cashFor&&(!Number.isFinite(Number(input.cashFor))||Number(input.cashFor)<0))return 'Informe um valor válido para troco.';
  return null;
}
export function deliveryExchangeError(first: Delivery, second: Delivery, couriers: Courier[], deliveries: Delivery[]): string | null {
  if (first.id === second.id || !first.courier_id || !second.courier_id || first.courier_id === second.courier_id) return 'Escolha uma entrega de outro motoboy.';
  if (![first, second].every(delivery => ['Pronto para entrega', 'Em rota'].includes(delivery.status))) return 'Uma das entregas não está mais disponível para troca.';
  const firstCourier = couriers.find(courier => courier.id === first.courier_id);
  const secondCourier = couriers.find(courier => courier.id === second.courier_id);
  if (!firstCourier || !secondCourier || !canReceiveCourierAssignments(firstCourier) || !canReceiveCourierAssignments(secondCourier)) return 'Um dos entregadores está inativo.';
  const others = deliveries.filter(delivery => delivery.id !== first.id && delivery.id !== second.id);
  return marmitaSelectionError(secondCourier, others, [first]) ?? marmitaSelectionError(firstCourier, others, [second]);
}
export const addressText = (a:DeliveryAddress) => [a.street,a.number,a.complement,a.neighborhood,a.city,a.state,a.postalCode].filter(Boolean).join(', ');
export const mapLocation = (a:DeliveryAddress) => a.latitude&&a.longitude?`${a.latitude},${a.longitude}`:addressText(a);
export function deliveryCoordinates(delivery:Pick<Delivery,'address'>):{latitude:number;longitude:number}|null {
  const latitude=Number(delivery.address.latitude);const longitude=Number(delivery.address.longitude);
  if(!delivery.address.latitude||!delivery.address.longitude||!Number.isFinite(latitude)||!Number.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return null;
  return {latitude,longitude};
}
export const canCorrectDeliveryMapPin = (delivery: Pick<Delivery, 'status'>) => delivery.status === 'Pronto para entrega' || delivery.status === 'Em rota';
export function googleMapsLink(address:DeliveryAddress) {return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(mapLocation(address))}`;}
export function routeMapsLink(deliveries:Delivery[],origin:string):string|null {
  if(!deliveries.length||deliveries.length>10)return null;
  const locations=deliveries.map(d=>mapLocation(d.address));const destination=locations.pop();
  const params=new URLSearchParams({api:'1',travelmode:'driving',destination:destination??''});
  if(origin.trim())params.set('origin',origin.trim());if(locations.length)params.set('waypoints',locations.join('|'));
  return `https://www.google.com/maps/dir/?${params}`;
}
export const sortDeliveries = (deliveries:Delivery[]) => [...deliveries].sort((a,b)=>`${a.address.neighborhood} ${a.address.street}`.localeCompare(`${b.address.neighborhood} ${b.address.street}`,'pt-BR',{sensitivity:'base'})||a.address.number.localeCompare(b.address.number,'pt-BR',{numeric:true}));
export function routeTotals(deliveries:Delivery[]) {
  const result={total:0,cash:0,card:0,pix:0,other:0};
  deliveries.forEach(d=>{result.total+=d.total??0;const due=d.due??0;const method=(d.payment_method??'').toLowerCase();if(method==='dinheiro')result.cash+=due;else if(method==='pix')result.pix+=due;else if(/crédito|débito|cartão/.test(method))result.card+=due;else result.other+=due;});return result;
}
export const isLateDelivery=(d:Pick<Delivery,'created_at'|'status'>,minutes:number,now=Date.now())=>!['Entregue','Cancelado'].includes(d.status)&&now-new Date(d.created_at).getTime()>minutes*60000;

export function partitionDeliveryRoutes(routes:DeliveryRoute[],deliveries:Delivery[]) {
  const active:DeliveryRoute[]=[];
  const completed:DeliveryRoute[]=[];
  routes.forEach(route=>{
    const open=deliveries.some(delivery=>delivery.route_id===route.id&&canFinishDelivery(delivery.status));
    (open?active:completed).push(route);
  });
  active.sort((a,b)=>a.created_at.localeCompare(b.created_at));
  completed.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  return {active,completed};
}