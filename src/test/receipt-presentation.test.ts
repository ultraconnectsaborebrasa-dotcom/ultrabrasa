import { describe, expect, it } from 'vitest';
import { modernReceiptMarkup, modernReceiptStyles } from '@/services/receiptPresentation';
import { formatReceipt, formatDeliveryTicket } from '@/services/thermalPrinter';
import { emptyDelivery, type Delivery } from '@/lib/delivery';
import type { Order } from '@/lib/pdv-store';

const order: Order = {
  id:'visual-fixture',number:1482,type:'Delivery',customer:'Maria <script>alert(1)</script>',
  customerPhone:'5573999990000',createdAt:Date.parse('2026-12-25T14:20:00Z'),status:'cozinha',paymentStatus:'pago',
  kitchen:{number:8,shift:'morning',shiftId:'test',openedAt:0},
  note:'Sem feijão e sem salada',discount:0,fee:0,serviceFee:false,
  items:[{uid:'1',productId:'1',name:'Marmita com churrasco',qty:1,price:19.9,note:'Sem arroz'},{uid:'2',productId:'2',name:'Guaraná 350 ml',qty:1,price:6,note:''}],
  payments:[{method:'Pix',amount:25.9}],delivery:{...emptyDelivery(),address:{...emptyDelivery().address,street:'Rua Jordânia',number:'301',neighborhood:'Minas Gerais',complement:'Casa 2',postalCode:'45820-000',reference:'Portão preto'}},
};
describe('modern thermal receipt presentation',()=>{
  it.each([28,42] as const)('preserves the real receipt data at %s columns',columns=>{
    const html=modernReceiptMarkup(formatReceipt(order,0,columns));
    expect(html).not.toBeNull();
    const doc=new DOMParser().parseFromString(html!,'text/html');
    expect(doc.querySelector('.receipt-number')?.textContent).toBe('COMANDA Nº 08');
    expect(doc.querySelector('.receipt-order')?.textContent).toBe('PEDIDO #1482');
    const address=doc.querySelector('.receipt-address')?.textContent;
    for(const field of ['Rua Jordania, 301','BAIRRO: Minas Gerais','COMPL.: Casa 2','CEP: 45820-000','REF: Portao preto'])expect(address).toContain(field);
    expect(doc.querySelector('.receipt-total')?.textContent).toContain('R$ 25,90');
    expect(doc.querySelector('.receipt-paid')?.textContent).toBe('PAGO NO PIX');
    expect(doc.querySelectorAll('.receipt-alert')).toHaveLength(2);
    expect(doc.querySelector('.receipt-note')?.textContent).toContain('Sem feijao e sem salada');
    expect(doc.querySelectorAll('.receipt-item')).toHaveLength(2);
    expect(doc.querySelector('script')).toBeNull();
    expect(doc.body.textContent).toContain('<script>');
  });
  it('also styles the delivery ticket and preserves the balance and reference',()=>{
    const d={ id:'d',order_id:'o',number:1482,customer:'Maria',phone:'',address:order.delivery!.address,created_at:'2026-12-25T14:20:00Z',delivered_at:null,status:'Em rota',route_id:null,position:1,courier_id:null,total:25.9,due:0,payment_method:'Pix',change:0,problem:null,items:order.items, note:order.note } satisfies Delivery;
    const doc=new DOMParser().parseFromString(modernReceiptMarkup(formatDeliveryTicket(d))!,'text/html');
    expect(doc.querySelector('.receipt-number')?.textContent).toBe('DELIVERY #1482');
    expect(doc.body.textContent).toContain('A RECEBER:R$ 0,00');
    expect(doc.querySelector('.receipt-address')?.textContent).toContain('REF: Portao preto');
  });
  it('preserves printer alignment and route sheet format',()=>{
    expect(modernReceiptMarkup('TESTE DE ALINHAMENTO\nPAPEL 58 MM / 28 COLUNAS')).toBeNull();
    expect(modernReceiptMarkup('ULTRACONNECT\nSABOR E BRASA\n------------------\nROTA')).toBeNull();
    expect(modernReceiptStyles(58)).toContain('20pt');
    expect(modernReceiptStyles(80)).toContain('23pt');
  });
  it('imprime os dados do catálogo sem destaque de observação quando o cliente não escreveu nada',()=>{
    const note='Catálogo digital — pedido C1838 · Pagamento na entrega (pendente): Crédito · Levar maquininha';
    const clean={...order,note,items:order.items.map(item=>({...item,note:''}))};
    const raw=formatReceipt(clean,0,42);
    expect(raw).toContain('C1838');
    expect(raw).toContain('Levar maquininha');
    expect(raw).toContain('Credito');
    expect(raw).not.toContain('ATENCAO: TEM OBSERVACAO');
    expect(raw).not.toContain('OBS:');
    const withNote=formatReceipt({...clean,note:note+' · Sem cebola'},0,42);
    expect(withNote).toContain('ATENCAO: TEM OBSERVACAO');
    expect(withNote).toContain('OBS: Sem cebola');
  });
});
