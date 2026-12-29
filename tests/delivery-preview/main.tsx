import React,{useEffect,useState} from 'react';
import {DeliveryIndicators} from '@/components/pdv/DeliveryIndicators';
import {deliveryQueueCounts,type DeliveryQueue} from '@/lib/delivery-priority';
import {installPdvBackGuard} from '@/lib/pdv-back-guard';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {CourierOperationsPanel} from '@/components/pdv/CourierOperationsPanel';
import {couriers,deliveries,routes} from './fixture';
import '@/styles.css';
const client =new QueryClient({defaultOptions:{queries:{retry:false}}});
function IndicatorsPreview(){
 const [active,setActive]=useState<DeliveryQueue|null>(null);
 useEffect(()=>installPdvBackGuard(()=>{document.body.dataset.backCount=String(Number(document.body.dataset.backCount??0)+1);}),[]);
 return <DeliveryIndicators counts={deliveryQueueCounts(deliveries)} active={active} onSelect={setActive}/>;
}
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><main style={{maxWidth:1600,margin:'auto',padding:12}}><h1 style={{fontSize:18,fontWeight:700,marginBottom:8}}>Ultrabrasa · Central de entregas</h1><p style={{fontSize:12,marginBottom:8}}>Prévia isolada · Dados fictícios · Mapa sem conexão externa</p><div className="mb-2 flex flex-wrap rounded-xl border bg-card p-2"><IndicatorsPreview/></div><CourierOperationsPanel admin deliveries={deliveries} routes={routes} couriers={couriers} onUrgency={()=>{}} onAssign={()=>{}} onEditAddress={()=>{}} onDeliverUnassigned={()=>{}} onTransfer={async()=>true} onExchange={async()=>true} onRelease={async()=>true} onReorder={async()=>true}/></main></QueryClientProvider>);
