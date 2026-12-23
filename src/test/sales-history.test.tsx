import {describe,it,expect} from 'vitest';
import {filterSales,summarizeSales,paidSalesSince,received} from '@/lib/sales-history';
import {paid,type Order} from '@/lib/pdv-store';
const sale=(patch:Partial<Order>={}):Order=>({id:'sale-1',number:1,type:'Balcão',customer:'Ana',items:[{uid:'item-1',productId:'p1',name:'Espeto',price:8,qty:3,note:''}],note:'',discount:0,fee:0,serviceFee:false,payments:[{method:'Pix',amount:24}],status:'pago',createdAt:new Date('2026-10-21T23:50:00').getTime(),paidAt:new Date('2026-10-22T00:10:00').getTime(),...patch});
describe('Histórico de vendas',()=>{
 it('mantém uma comanda finalizada no histórico quando edição gera diferença',()=>{expect(filterSales([sale({status:'retirado',paymentStatus:'pendente',balanceDue:8})],'','')).toHaveLength(1);});
 it('usa a data do pagamento para uma venda que passou da meia-noite',()=>{expect(filterSales([sale()],'2026-10-22','2026-10-22')).toHaveLength(1);expect(filterSales([sale()],'2026-10-21','2026-10-21')).toHaveLength(0);});
 it('inclui o último minuto da data final mas não o dia seguinte',()=>{const last=sale({paidAt:new Date('2026-10-22T23:59:59').getTime()});const next=sale({id:'next',paidAt:new Date('2026-10-23T00:00:00').getTime()});expect(filterSales([last,next],'2026-10-22','2026-10-22').map(o=>o.id)).toEqual(['sale-1']);});
 it('mostra cancelados mas não soma no faturamento e nas quantidades',()=>{const rows=filterSales([sale(),sale({id:'cancel',status:'cancelado'})],'','');expect(rows).toHaveLength(2);expect(summarizeSales(rows)).toMatchObject({count:1,revenue:24,units:3,ticket:24});});
 it('agrega quantidades pelo produto mesmo com mudança de nome',()=>{const renamed=sale({id:'second',items:[{uid:'2',productId:'p1',name:'Espeto de carne',price:9,qty:2,note:''}],payments:[{method:'Dinheiro',amount:18}]});expect(summarizeSales([sale(),renamed]).products).toEqual([{id:'p1',name:'Espeto',qty:5,amount:42}]);});
 it('mantém produtos distintos com o mesmo nome separados',()=>{const other=sale({items:[{uid:'2',productId:'p2',name:'Espeto',price:8,qty:1,note:''}]});expect(summarizeSales([sale(),other]).products.map(p=>p.qty)).toEqual([3,1]);});
 it('retorna vazio em intervalo invertido ou inválido',()=>{expect(filterSales([sale()],'2026-10-23','2026-10-21')).toEqual([]);expect(filterSales([sale()],'invalid','')).toEqual([]);});
 it('histórico funciona independentemente da abertura do caixa',()=>{expect(summarizeSales([sale()]).revenue).toBe(24);expect(filterSales([sale()],'','')).toHaveLength(1);});
 it('separa unidades e recebimentos por dia sem somar cancelamentos',()=>{const rows=[sale(),sale({id:'day2',paidAt:new Date('2026-10-23T10:00:00').getTime()}),sale({id:'cancel',status:'cancelado'})];expect(summarizeSales(rows).days).toEqual([{date:'2026-10-23',count:1,units:3,revenue:24},{date:'2026-10-22',count:1,units:3,revenue:24}]);});
 it('soma pagamentos divididos nas respectivas formas sem incluir cancelados',()=>{expect(summarizeSales([sale({payments:[{method:'Pix',amount:14},{method:'Dinheiro',amount:10}]}),sale({id:'cancel',status:'cancelado'})]).payments).toEqual([{method:'Pix',amount:14},{method:'Dinheiro',amount:10}]);});
 it('inclui vendas legadas no turno pela criação quando não há data de pagamento',()=>{const legacy=sale({paidAt:undefined});expect(paidSalesSince([legacy,sale({id:'cancel',status:'cancelado'})],new Date('2026-10-21T00:00:00').getTime()).map(o=>o.id)).toEqual(['sale-1']);expect(paidSalesSince([legacy],new Date('2026-10-22T00:00:00').getTime())).toEqual([]);});
});

describe('Consumo da equipe fora dos recebimentos', () => {
 it('mantém a comanda quitada sem somar o desconto de Lucas nas entradas ou nos dias', () => {
  const consumption = sale({payments:[{method:'Descontar de funcionário',amount:120.77}]});
  expect(paid(consumption)).toBe(120.77);
  expect(received(consumption)).toBe(0);
  expect(summarizeSales([consumption])).toMatchObject({count:1,revenue:0,payments:[],days:[{revenue:0}]});
 });
 it('soma somente os recebimentos reais junto de consumo e comprovante não conferido', () => {
  const mixed = sale({payments:[{method:'Descontar de funcionário',amount:39.8},{method:'Dinheiro',amount:10},{method:'Pix',amount:15},{method:'Pix',amount:7,verification:'unverified'}]});
  expect(received(mixed)).toBe(25);
  expect(summarizeSales([mixed])).toMatchObject({revenue:25,unverified:7,payments:[{method:'Pix',amount:15},{method:'Dinheiro',amount:10}]});
 });
});
