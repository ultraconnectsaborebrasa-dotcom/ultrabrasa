import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({qr:vi.fn(),print:vi.fn()}));
vi.mock('@/services/deliveryQr',()=>({receiptDeliveryQr:mocks.qr}));
vi.mock('@/services/browserPrinter',()=>({printBrowserReceipt:mocks.print}));
import { printOrder, printDeliveryTicket } from '@/services/thermalPrinter';
import type { Order } from '@/lib/pdv-store';
import type { Delivery } from '@/lib/delivery';
import { emptyAddress } from '@/lib/delivery';
const order:Order={id:'qr-order',number:10,type:'Delivery',createdAt:Date.parse('2026-12-23T22:00:00Z'),status:'cozinha',customer:'Teste',note:'',items:[{uid:'1',productId:'1',name:'Lanche',qty:1,price:20,note:''}],payments:[],discount:0,fee:0,serviceFee:false,delivery:{address:{...emptyAddress(),street:'Rua teste',number:'1',neighborhood:'Centro'},paymentMethod:'Pix',cashFor:''}};
beforeEach(()=>{vi.clearAllMocks();localStorage.clear();mocks.qr.mockResolvedValue('<svg/>');mocks.print.mockResolvedValue(undefined);});
describe('todos os cupons de entrega',()=>{
  it('inclui QR no primeiro cupom normal e na reimpressão',async()=>{
    await printOrder(order,0,{manual:true});await printOrder(order,0,{manual:true});
    expect(mocks.qr).toHaveBeenCalledWith('qr-order',expect.objectContaining({id:'qr-order'}));
    expect(mocks.print).toHaveBeenCalledWith(expect.stringContaining('Rua teste'),80,'<svg/>');expect(mocks.print).toHaveBeenCalledTimes(2);
  });
  it('envia a marmita com observação ao gerador de QR e destaca a observação e a bebida na impressão',async()=>{
    const special={...order,createdAt:Date.parse('2026-12-23T14:00:00Z'),note:'Sem feijão',items:[{...order.items[0]!,name:'Marmita completa'},{...order.items[0]!,uid:'2',name:'Coca-Cola',qty:2}]};
    await printOrder(special,0,{manual:true});
    expect(mocks.qr).toHaveBeenCalledWith('qr-order',expect.objectContaining({note:'Sem feijão'}));
    const text=mocks.print.mock.calls[0]?.[0];
    expect(text).toContain('ATENCAO: TEM OBSERVACAO');
    expect(text).toContain('ATENCAO: TEM REFRIGERANTE');
    expect(text).toContain('OBS: Sem feijao');
  });
  it('inclui QR também no cupom personalizado de Rotas',async()=>{
    const delivery={id:'delivery-qr',order_id:'qr-order',number:10,customer:'Teste',phone:'',address:order.delivery!.address,created_at:'2026-12-23T22:00:00Z',delivered_at:null,status:'Pronto para entrega',route_id:null,courier_id:null,position:0,total:20,due:20,payment_method:'Pix',change:0,problem:null,items:order.items} satisfies Delivery;
    await printDeliveryTicket(delivery);expect(mocks.qr).toHaveBeenCalledWith('qr-order',delivery);expect(mocks.print).toHaveBeenCalledWith(expect.stringContaining('Rua teste'),80,'<svg/>');
  });
});
