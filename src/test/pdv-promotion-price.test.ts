import { afterEach, describe, expect, it } from 'vitest';
import { addToDraft, emptyDraft, getState, replaceState, type Product } from '@/lib/pdv-store';
const original=getState();
afterEach(()=>replaceState(original));
describe('preço promocional nas novas vendas do PDV',()=>{
 it('não agrupa uma unidade nova com uma unidade cotada por outro preço',()=>{
  const product:Product={id:'test-promo',name:'Marmita fictícia',category:'Marmitas',price:25,cost:12,stock:5,minStock:1,favorite:false,active:true};
  replaceState({...original,draft:emptyDraft()});
  addToDraft(product);
  addToDraft({...product,price:19.9});
  addToDraft({...product,price:19.9});
  expect(getState().draft.items.map(i=>[i.price,i.qty])).toEqual([[25,1],[19.9,2]]);
 });
});
