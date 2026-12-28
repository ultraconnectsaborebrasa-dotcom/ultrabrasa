import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {CourierOperationsPanel} from '@/components/pdv/CourierOperationsPanel';
import {couriers,deliveries,routes} from './fixture';
import '@/styles.css';
const client =new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><main style={{maxWidth:1600,margin:'auto',padding:12}}><h1 style={{fontSize:18,fontWeight:700,marginBottom:8}}>Ultrabrasa · Central de entregas</h1><p style={{fontSize:12,marginBottom:8}}>Prévia isolada · Dados fictícios · Mapa sem conexão externa</p><CourierOperationsPanel admin deliveries={deliveries} routes={routes} couriers={couriers} onAssign={()=>{}} onEditAddress={()=>{}} onDeliverUnassigned={()=>{}} onTransfer={async()=>true} onExchange={async()=>true} onRelease={async()=>true} onReorder={async()=>true}/></main></QueryClientProvider>);
