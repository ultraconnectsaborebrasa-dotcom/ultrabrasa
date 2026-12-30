import {beforeEach,describe,expect,it,vi} from 'vitest';
import {printCentralJob} from '@/services/thermalPrinter';
import type {CentralJob} from '@/lib/remote-print';
import type {Delivery} from '@/lib/delivery';
import type {Order} from '@/lib/pdv-store';

const mocks=vi.hoisted(()=>({rpc:vi.fn(),send:vi.fn(),qr:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc}}));
vi.mock('@/services/browserPrinter',()=>({printBrowserReceipt:mocks.send}));
vi.mock('@/services/deliveryQr',()=>({receiptDeliveryQr:mocks.qr}));
vi.mock('@/lib/pdv-store',()=>({totals:()=>({sub:19.9,total:19.9,service:0}),getState:()=>({orders:[]}),isSaving:()=>false}));

const delivery:Delivery={id:'d',order_id:'o',number:7,customer:'Cliente Teste',phone:'0000',address:{label:'Casa',street:'Rua Teste',number:'1',neighborhood:'Centro',city:'Eunápolis',state:'BA',postalCode:'',complement:'',reference:'',latitude:'',longitude:''},created_at:'2026-12-30T22:00:00Z',delivered_at:null,status:'Pronto para entrega',route_id:null,position:0,courier_id:null,total:19.9,due:19.9,payment_method:'Dinheiro',change:0,problem:null,items:[{name:'Marmita',qty:1}]};
const order:Order={id:'o',number:7,type:'Delivery',customer:'Cliente Teste',customerPhone:'0000',createdAt:Date.parse(delivery.created_at),status:'cozinha',note:'',discount:0,fee:0,serviceFee:false,payments:[],items:[{uid:'i',productId:'p',name:'Marmita',qty:1,price:19.9,note:''}]};
const job:CentralJob={id:'job',lease:'lease',target:'kitchen',order,pct:0,deviceReceipt:{delivery,qrCode:'UBDEL1:10000000-0000-0000-0000-000000000004'}};
beforeEach(()=>{mocks.rpc.mockReset();mocks.qr.mockReset();mocks.send.mockReset().mockResolvedValue(undefined);});
describe('device receipts require no staff endpoints',()=>{
 it('prints the complete address and leased QR on kitchen receipt without calling staff RPCs',async()=>{
  await printCentralJob(job);
  expect(mocks.send).toHaveBeenCalledWith(expect.stringContaining('Rua Teste'),80,expect.stringContaining('<svg'));
  expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.qr).not.toHaveBeenCalled();
 });
 it('prints the delivery ticket with payment, address and QR using only leased data',async()=>{
  await printCentralJob({...job,target:'delivery'});
  expect(mocks.send).toHaveBeenCalledWith(expect.stringContaining('Dinheiro'),80,expect.stringContaining('<svg'));
  expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.qr).not.toHaveBeenCalled();
 });
 it('stops incomplete jobs instead of printing an addressless receipt or doing a staff lookup',async()=>{
  await expect(printCentralJob({...job,deviceReceipt:{delivery:null,qrCode:null}})).rejects.toThrow('endereço completo');
  expect(mocks.send).not.toHaveBeenCalled();expect(mocks.rpc).not.toHaveBeenCalled();
 });
});
