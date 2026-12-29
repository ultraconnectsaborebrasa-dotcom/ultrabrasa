import React,{useEffect,useState} from 'react';
import {DeliveryIndicators} from '@/components/pdv/DeliveryIndicators';
import {deliveryQueueCounts,type DeliveryQueue} from '@/lib/delivery-priority';
import {installPdvBackGuard} from '@/lib/pdv-back-guard';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {CatalogPrice} from '@/components/catalog/CatalogPrice';
import {CatalogPromotionEditor} from '@/components/pdv/CatalogPromotionEditor';
import {CourierOperationsPanel} from '@/components/pdv/CourierOperationsPanel';
import {couriers,deliveries,routes} from './fixture';
import '@/styles.css';
const client =new QueryClient({defaultOptions:{queries:{retry:false}}});
function IndicatorsPreview(){
 const [active,setActive]=useState<DeliveryQueue|null>(null);
 useEffect(()=>installPdvBackGuard(()=>{document.body.dataset.backCount=String(Number(document.body.dataset.backCount??0)+1);}),[]);
 return <DeliveryIndicators counts={deliveryQueueCounts(deliveries)} active={active} onSelect={setActive}/>;
}
function PromotionPreview(){
 const [price,setPrice]=useState(67.9);
 return <main className="mx-auto max-w-4xl space-y-4 p-3">
   <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
    {[{name:'Hambúrguer em promoção',price,regularPrice:price<67.9?67.9:null},{name:'Outro hambúrguer',price:35.9,regularPrice:null}].map(product=><article key={product.name} className="flex min-w-0 flex-col overflow-hidden rounded-[1.35rem] border bg-card p-3 sm:p-4"><h3 className="min-h-10 font-bold">{product.name}</h3><div className="mt-auto flex min-h-12 items-end justify-between gap-2 pt-3"><CatalogPrice price={product.price} regularPrice={product.regularPrice} className="font-display text-lg font-extrabold text-primary sm:text-xl"/><button className="size-10 shrink-0 rounded-full bg-primary text-primary-foreground" aria-label={'Adicionar '+product.name}>+</button></div></article>)}
   </div>
   <div className="max-w-md"><CatalogPromotionEditor name="Hambúrguer em promoção" price={price} regularPrice={price===67.9?null:67.9} busy={false} onSave={async next=>{setPrice(next??67.9);return true;}}/></div>
 </main>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}>{new URLSearchParams(location.search).has("promocao")?<PromotionPreview/>:<main style={{maxWidth:1600,margin:'auto',padding:12}}><h1 style={{fontSize:18,fontWeight:700,marginBottom:8}}>Ultrabrasa · Central de entregas</h1><p style={{fontSize:12,marginBottom:8}}>Prévia isolada · Dados fictícios · Mapa sem conexão externa</p><div className="mb-2 flex flex-wrap rounded-xl border bg-card p-2"><IndicatorsPreview/></div><CourierOperationsPanel admin deliveries={deliveries} routes={routes} couriers={couriers} onUrgency={()=>{}} onAssign={()=>{}} onEditAddress={()=>{}} onDeliverUnassigned={()=>{}} onTransfer={async()=>true} onExchange={async()=>true} onRelease={async()=>true} onReorder={async()=>true}/></main>}</QueryClientProvider>);
