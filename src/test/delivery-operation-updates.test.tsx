import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DEFAULT_DISTRICTS, validateDistricts } from '@/lib/eunapolis-delivery';
import { appendContourPoint, canSaveContours, changeDistrictContour, undoContourPoint } from '@/lib/district-contour-edit';
import { emptyAddress, type Delivery } from '@/lib/delivery';
import { operationHistoryDay, operationHistorySummary, filterOperationHistory, matchingHistoryOrder } from '@/lib/delivery-operation-history';
import type { HistoryOrder } from '@/lib/order-history';
import { changeDeliveryAddress, DeliveryAddressEditor } from '@/components/pdv/DeliveryAddressEditor';
import { DeliveryOperationHistory } from '@/components/pdv/DeliveryOperationHistory';
const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
const delivery=(overrides:Partial<Delivery>={}):Delivery=>({id:'delivery-1',order_id:'order-1',number:123,customer:'João Teste',phone:'73999999999',address:emptyAddress(),created_at:new Date().toISOString(),delivered_at:null,status:'Entregue',route_id:null,position:1,courier_id:'courier-1',total:20,due:0,payment_method:'Pix',change:0,problem:null,items:[],...overrides});
describe('contornos livres',()=>{
 it('mantém as demais zonas, permite desenho irregular e cor livre e desfaz',()=>{
  const id=DEFAULT_DISTRICTS[0]!.id;
  const points=[{lat:-16.35,lng:-39.58},{lat:-16.36,lng:-39.57},{lat:-16.37,lng:-39.58},{lat:-16.365,lng:-39.59},{lat:-16.355,lng:-39.588}];
  const zones=changeDistrictContour(DEFAULT_DISTRICTS,id,()=>({color:'#123abc',contour:points}));
  expect(zones[0]!.contour).toEqual(points);expect(zones[0]!.color).toBe('#123abc');
  expect(zones[1]).toBe(DEFAULT_DISTRICTS[1]);expect(canSaveContours(zones)).toBe(true);
  expect(undoContourPoint(points)).toHaveLength(4);
  expect(canSaveContours(changeDistrictContour(zones,id,()=>({contour:[]})))).toBe(false);
 });
 it('limita a 200 pontos e rejeita coordenadas inválidas',()=>{
  const point={lat:-16,lng:-39};const points=Array.from({length:199},()=>point);
  expect(appendContourPoint(points,point)).toHaveLength(200);
  expect(()=>appendContourPoint([...points,point],point)).toThrow();
  expect(()=>appendContourPoint([],{lat:91,lng:0})).toThrow();
 });
});
describe('histórico da operação',()=>{
 it('filtra pelo dia em São Paulo, status, entregador, nome e telefone',()=>{
  const a=delivery({created_at:'2026-12-27T01:00:00Z'});
  const b=delivery({id:'other',created_at:'2026-12-27T04:00:00Z',status:'Cancelado',courier_id:null});
  expect(operationHistoryDay([a,b],'2026-12-26')).toEqual([a]);
  expect(operationHistorySummary([a,b]).find(x=>x.status==='Entregue')?.count).toBe(1);
  expect(filterOperationHistory([a,b],'Entregue','courier-1','joao')).toEqual([a]);
  expect(filterOperationHistory([a,b],'','unassigned','(73) 99999')).toEqual([b]);
  expect(matchingHistoryOrder([{id:'other',number:123} as HistoryOrder],a.order_id)).toBeNull();
 });
 it('abre sem consulta adicional e carrega apenas os detalhes do pedido selecionado',async()=>{
  rpc.mockResolvedValue({data:{total:1,orders:[{id:'order-1',number:123,sellerName:'Atendente Teste',paidByName:'Caixa Teste',payments:[{method:'Pix',amount:20,at:Date.now(),byName:'Caixa Teste',courierName:null,employeeName:null,origin:null,verification:null}],createdAt:Date.now(),source:null,edits:[],adjustments:[],delivery:null,cancel:null,receipts:[]}]},error:null});
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  const close=vi.fn();
  render(<QueryClientProvider client={client}><DeliveryOperationHistory open onClose={close} deliveries={[delivery()]} couriers={[]}/></QueryClientProvider>);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(rpc).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'Atendimento, baixas e alterações'}));
  await waitFor(()=>expect(screen.getByText('Atendente Teste')).toBeTruthy());
  expect(rpc).toHaveBeenCalledWith('search_pdv_order_history',{p_query:'#123'});
  expect(screen.getAllByText(/Caixa Teste/).length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Buscar no histórico'),{target:{value:'inexistente'}});
  expect(screen.getByText('Nenhuma entrega encontrada.')).toBeTruthy();
 });
});
describe('edição de endereço',()=>{
 it('remove a posição antiga ao mudar rua e preserva ao ajustar referência',()=>{
  const a={...emptyAddress(),street:'Rua A',latitude:'-16',longitude:'-39'};
  expect(changeDeliveryAddress(a,'street','Rua B')).toMatchObject({street:'Rua B',latitude:'',longitude:''});
  expect(changeDeliveryAddress(a,'reference','Portão')).toMatchObject({latitude:'-16',longitude:'-39',reference:'Portão'});
  const change=vi.fn();render(<DeliveryAddressEditor address={a} onChange={change}/>);
  fireEvent.change(screen.getByLabelText('Rua'),{target:{value:'Rua C'}});
  expect(change).toHaveBeenCalledWith(expect.objectContaining({street:'Rua C',latitude:'',longitude:''}));
 });
});
