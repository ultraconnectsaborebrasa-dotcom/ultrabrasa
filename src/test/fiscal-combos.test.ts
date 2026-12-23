import { describe, expect, it } from 'vitest';
import { allocateCents, composeFiscalOrder, KIDS_COMPONENT_ID } from '@/lib/fiscal-combos';
import { fiscalOrderSchema, buildFiscalTestPayload } from '@/lib/fiscal-issuance';
import type { FiscalProfile } from '@/lib/fiscal';
const own = (product_id:string, product_name:string):FiscalProfile => ({product_id,product_name,supply_type:'own',origin:'0',status:'validated',ncm:'16025000',cfop:'5101',csosn:'102',cest:'1707906',pis_cst:'99',cofins_cst:'99',notes:'Fixture'});
const catalog = [
  {id:'banana',name:'BananaConnect',price:37.97}, {id:'burger',name:'ConnectBurguer',price:25.97},
  {id:'fries',name:'Fritas Tradicionais P',price:10}, {id:'guarana',name:'Guaraná 350 ml',price:6},
  {id:'coke',name:'Coca Cola 350 ml',price:6},
  {id:'c1',name:'Combo 2 BananaConnect',price:64.90}, {id:'c2',name:'Combo Connectburg+ batata p+ refrigerante lata',price:35.99},
  {id:'c3',name:'Combo Promocional 2 Connect + 2 Refrigerante lata',price:49.97}, {id:'c4',name:'UltraKids',price:29.97},
];
const profiles = [
  own('banana','BananaConnect'), own('burger','ConnectBurguer'), {...own('fries','Fritas Tradicionais P'), ncm:'20052000',cest:'1703200'},
  {...own('guarana','Guaraná 350 ml'), supply_type:'resale' as const,ncm:'22021000',cest:'0301002',cfop:'5405',csosn:'500',pis_cst:'06',cofins_cst:'06'},
  own(KIDS_COMPONENT_ID,'Sanduíche UltraKids'),
];
function order(id:string, qty=1) {
  const p=catalog.find(p=>p.id===id)!;
  return fiscalOrderSchema.parse({id:'fixture',number:1,type:'Balcão',status:'pronto',paymentStatus:'pago',items:[{productId:id,name:p.name,price:p.price,qty}],payments:[{method:'Pix',amount:Math.round(p.price*qty*100)/100}],invoice:{requested:true}});
}
describe('composição fiscal de combos',()=>{
  it.each([['c1',2],['c2',3],['c3',4],['c4',2]] as const)('expande %s mantendo mercadorias e total', (id,units)=>{
    for(const qty of [1,2,3,5]) {
      const original=order(id,qty), before=JSON.stringify(original);
      const result=composeFiscalOrder(original,profiles,catalog);
      expect(result.errors).toEqual([]);
      expect(result.order.items.reduce((s,i)=>s+i.qty,0)).toBe(units*qty);
      expect(result.order.items.reduce((s,i)=>s+Math.round(i.qty*i.price*100),0)).toBe(Math.round(original.items[0]!.qty*original.items[0]!.price*100));
      expect(result.order.items.some(i=>i.productId===id)).toBe(false);
      expect(buildFiscalTestPayload(result.order,profiles).ValorTotal).toBe(original.payments[0]!.amount);
      expect(JSON.stringify(original)).toBe(before);
    }
  });
  it('fixa UltraKids em R$19,97 e R$10,00',()=>{
    expect(composeFiscalOrder(order('c4'),profiles,catalog).summaries[0]?.components.map(p=>p.total)).toEqual([19.97,10]);
  });
  it('usa apenas Guaraná, nunca Coca-Cola ou SKU substituto',()=>{
    for(const id of ['c2','c3']) {
      const result=composeFiscalOrder(order(id),profiles,catalog);
      expect(result.order.items.some(i=>i.productId==='guarana')).toBe(true);
      expect(result.order.items.some(i=>i.productId==='coke')).toBe(false);
      expect(composeFiscalOrder(order(id),profiles,catalog.filter(p=>p.id!=='guarana')).errors).not.toEqual([]);
    }
  });
  it('bloqueia ID duplicado e perfil de lata não validado',()=>{
    expect(composeFiscalOrder(order('c2'),profiles,[...catalog,{...catalog[3]!,name:'Outro'}]).errors).not.toEqual([]);
    expect(composeFiscalOrder(order('c2'),profiles.filter(p=>p.product_id!=='guarana'),catalog).errors).not.toEqual([]);
  });
  it('gera CSOSN 500 e CST 99 sem substituir os códigos',()=>{
    const result=composeFiscalOrder(order('c2'),profiles,catalog);
    const products=buildFiscalTestPayload(result.order,profiles).Produtos;
    expect(products.find(p=>p.CodProdutoServico==='guarana')?.Imposto.ICMS.CodSituacaoTributaria).toBe('500');
    expect(products.find(p=>p.CodProdutoServico==='burger')?.Imposto.PIS).toEqual({CodSituacaoTributaria:'99',BaseCalculo:0,Aliquota:0});
  });
  it('rateia centavos sem perda',()=>{expect(allocateCents(5,[1,1,1])).toEqual([2,2,1]);});
});
