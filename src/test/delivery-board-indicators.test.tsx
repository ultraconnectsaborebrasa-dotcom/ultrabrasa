import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeliveryBoard } from '@/components/pdv/DeliveryBoard';
import { emptyDelivery,type Delivery } from '@/lib/delivery';
const { rpc }=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc,from:()=>({select:()=>({like:()=>({in:async()=>({data:[],error:null})})})})}}));
vi.mock('@tanstack/react-router',async original=>({...await original<typeof import('@tanstack/react-router')>(),getRouteApi:()=>({useSearch:()=>({})})}));
vi.mock('@tanstack/react-start',async original=>({...await original<typeof import('@tanstack/react-start')>(),useServerFn:()=>async()=>{}}));
vi.mock('@/lib/delivery-district-cloud',()=>({useDistrictCatalog:()=>null}));
vi.mock('@/lib/delivery-payment',async original=>({...await original<typeof import('@/lib/delivery-payment')>(),useCustomerPaidClaims:()=>new Map()}));
vi.mock('@/components/pdv/DeliveryRoutesView',()=>({DeliveryRoutesView:({otherActionsOpen,readyFocus,onCloseOtherActions}: {otherActionsOpen:boolean;readyFocus:number;onCloseOtherActions:()=>void})=><div><p>Fila de designação · {readyFocus}</p>{otherActionsOpen&&<div role="dialog" aria-label="Outras ações de entregas"><button onClick={onCloseOtherActions}>Fechar ações</button></div>}</div>}));
vi.mock('@/components/pdv/DeliveryDeparture',()=>({DeliveryDeparture:()=>null}));
vi.mock('@/components/pdv/OrderContactInfo',()=>({OrderContactInfo:()=>null}));
const make=(number:number,status:Delivery['status'],mins=0,extra:Partial<Delivery>={}):Delivery=>({id:String(number),order_id:String(number),number,customer:'Cliente '+number,phone:'',address:emptyDelivery().address,created_at:new Date(Date.now()-mins*60000).toISOString(),delivered_at:null,status,route_id:null,courier_id:null,position:0,total:null,due:null,payment_method:'Pix',change:null,problem:null,items:[{name:'Marmita',qty:2}],...extra});
function board(){
 const rows=[make(1,'Pronto para entrega'),make(2,'Em rota',61,{route_id:'r',courier_id:'c'}),make(3,'Aguardando preparo'),make(4,'Entregue',89),make(5,'Pronto para entrega',0,{route_id:'r',courier_id:'c'})];
 rpc.mockImplementation(async(name,args)=>{if(name==='set_delivery_urgency'){const row=rows.find(d=>d.id===args.p_delivery_id);if(row)row.urgent_at=args.p_urgent?new Date().toISOString():null;}return {data:{deliveries:[...rows],routes:[],couriers:[],marmita_products:[]},error:null};});
 return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><DeliveryBoard admin/></QueryClientProvider>);
}
describe('Central de entregas',()=>{
 afterEach(cleanup);
 it('exibe contadores coerentes, abre a designação e filtra a fila de atrasos',async()=>{
  board();
  const counters=screen.getByLabelText('Indicadores de entregas');
  await waitFor(()=>expect(within(counters).getByRole('button',{name:'Prontos 1'})).toBeVisible());
  expect(within(counters).getByRole('button',{name:'Marmitas 2'})).toBeVisible();
  fireEvent.click(within(counters).getByRole('button',{name:'Marmitas 2'}));
  expect(screen.getByText('Fila de designação · 1')).toBeVisible();
  fireEvent.click(within(counters).getByRole('button',{name:'Atrasados 1'}));
  expect(screen.getByRole('region',{name:'Fila selecionada'})).toHaveTextContent('Atrasados · mais de 60 min');
  expect(screen.getByText('#2 · Cliente 2')).toBeVisible();
  expect(screen.queryByText('#1 · Cliente 1')).not.toBeInTheDocument();
  expect(screen.queryByText('#4 · Cliente 4')).not.toBeInTheDocument();
 });
 it('abre e fecha as outras ações pelo menu e envia a alteração isolada de urgência',async()=>{
  board(); await screen.findByText('Fila de designação · 0');
  fireEvent.click(screen.getByLabelText('Mais opções'));
  fireEvent.click(screen.getByRole('button',{name:'Outras ações de entregas'}));
  expect(screen.getByRole('dialog',{name:'Outras ações de entregas'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Fechar ações'}));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByLabelText('Indicadores de entregas')).getByRole('button',{name:'Em rota 1'}));
  fireEvent.click(await screen.findByRole('button',{name:'Marcar urgente do pedido #2'}));
  await waitFor(()=>expect(rpc).toHaveBeenCalledWith('set_delivery_urgency',{p_delivery_id:'2',p_urgent:true}));
 });
});
