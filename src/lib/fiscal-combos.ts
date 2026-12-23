// Fiscal-only expansion. Never alter the commercial order, price, inventory or payments.
import type { FiscalProfile } from './fiscal';
import type { FiscalOrder } from './fiscal-issuance';

export type FiscalCatalogProduct = { id: string; name: string; price: number };
export const FIXED_DRINK_NAME = 'Guaraná 350 ml';
export const KIDS_SANDWICH_WEIGHT = 1997;
export const KIDS_FRIES_WEIGHT = 1000;
export type FiscalComboSummary = { name: string; components: { name: string; qty: number; total: number }[] };
export const KIDS_COMPONENT_ID = 'fiscal-component-ultrakids-sanduiche';
const keyName = (name: string) => name.trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
const recipes = new Map([
  [keyName('Combo 2 BananaConnect'), 'banana'],
  [keyName('Combo Connectburg+ batata p+ refrigerante lata'), 'connect'],
  [keyName('Combo Promocional 2 Connect + 2 Refrigerante lata'), 'promo'],
  [keyName('UltraKids'), 'kids'],
] as const);
export function isFiscalCombo(name: string) { return recipes.has(keyName(name)); }

const cents = (v: number) => Math.round(v * 100);
export function allocateCents(total: number, weights: number[]): number[] {
  if (!Number.isSafeInteger(total) || total < 0 || !weights.length || weights.some(w => !Number.isSafeInteger(w) || w <= 0)) throw new Error('Valores inválidos para rateio fiscal.');
  const sum = weights.reduce((a,b)=>a+b,0);
  if (!Number.isSafeInteger(sum) || weights.some(w=>!Number.isSafeInteger(total*w))) throw new Error('Valor fiscal excede o limite de cálculo.');
  const result = weights.map(w => Math.floor(total*w/sum));
  const remaining = total - result.reduce((a,b)=>a+b,0);
  const rank = weights.map((w,i)=>({i, remainder:(total*w)%sum})).sort((a,b)=>b.remainder-a.remainder || a.i-b.i);
  for (let i=0;i<remaining;i++) result[rank[i]!.i]!++;
  return result;
}

export function composeFiscalOrder(order: FiscalOrder, profiles: FiscalProfile[], catalog: FiscalCatalogProduct[]) {
  const errors: string[] = [];
  const summaries: FiscalComboSummary[] = [];
  const items: FiscalOrder['items'] = [];
  const profileById = new Map(profiles.map(p=>[p.product_id,p]));
  const productForName = (name: string) => {
    const matches = catalog.filter(p=>keyName(p.name)===keyName(name));
    if (matches.length!==1) throw new Error(name+': o componente precisa ter cadastro único no PDV.');
    const found=matches[0]!;
    if (catalog.filter(p=>p.id===found.id).length!==1) throw new Error(name+': ID do componente duplicado no PDV.');
    if (!Number.isFinite(found.price) || cents(found.price)<=0) throw new Error(name+': preço individual inválido para o rateio.');
    return found;
  };
  // Only real, separately registered canned soft drinks with a validated fiscal profile.
  const canDrink = (p: FiscalCatalogProduct) => {
    const f=profileById.get(p.id);
    return f?.status==='validated' && f.supply_type==='resale' && f.ncm==='22021000' && f.cest==='0301002' && Number.isFinite(p.price) && cents(p.price)>0;
  };
  for (const line of order.items) {
    const catalogMatches=catalog.filter(p=>p.id===line.productId);
    const current=catalogMatches.length===1?catalogMatches[0]:undefined;
    const recipe=recipes.get(keyName(line.name));
    const currentRecipe=current?recipes.get(keyName(current.name)):undefined;
    if (!recipe && !currentRecipe && !/\bcombo\b/i.test(line.name)) { items.push({...line}); continue; }
    if (!recipe || recipe!==currentRecipe) { errors.push(line.name+': combo não reconhecido ou cadastro alterado; confira a composição.'); continue; }
    if (!Number.isSafeInteger(line.qty) || line.qty<1 || line.qty>100 || !Number.isSafeInteger(cents(line.price*line.qty)) || cents(line.price)<=0) { errors.push(line.name+': quantidade ou valor inválido para combo.'); continue; }
    try {
      const parts: {id:string;name:string;qty:number;weight:number}[]=[];
      const add=(p:FiscalCatalogProduct,qty:number)=>{
        const found=parts.find(x=>x.id===p.id);
        if(found) { found.qty+=qty;found.weight+=qty*cents(p.price); }
        else parts.push({id:p.id,name:p.name,qty,weight:qty*cents(p.price)});
      };
      if(recipe==='banana') add(productForName('BananaConnect'),2*line.qty);
      if(recipe==='connect' || recipe==='promo') {
        add(productForName('ConnectBurguer'),(recipe==='promo'?2:1)*line.qty);
        if(recipe==='connect')add(productForName('Fritas Tradicionais P'),line.qty);
        const drink=productForName(FIXED_DRINK_NAME);
        if(!canDrink(drink))throw new Error(FIXED_DRINK_NAME+': perfil fiscal de refrigerante lata não validado.');
        add(drink,(recipe==='promo'?2:1)*line.qty);
      }
      if(recipe==='kids') {
        const sandwich=profileById.get(KIDS_COMPONENT_ID);
        if(!sandwich || sandwich.status!=='validated') throw new Error('Cadastre o componente fiscal interno do sanduíche UltraKids.');
        const fries=productForName('Fritas Tradicionais P');
        // Owner-approved weights: R$ 19,97 sandwich and R$ 10,00 fries at the R$ 29,97 price.
        parts.push({id:KIDS_COMPONENT_ID,name:sandwich.product_name,qty:line.qty,weight:KIDS_SANDWICH_WEIGHT*line.qty});
        parts.push({id:fries.id,name:fries.name,qty:line.qty,weight:KIDS_FRIES_WEIGHT*line.qty});
      }
      const values=allocateCents(cents(line.price*line.qty),parts.map(p=>p.weight));
      const expanded: FiscalOrder['items']=[];
      for(const [i,p] of parts.entries()) {
        const amount=values[i]!;
        const unit=Math.floor(amount/p.qty);
        if(unit<=0)throw new Error('rateio produziria um componente com preço zero.');
        const residual=amount-unit*p.qty;
        // Split odd cents into at most two lines so qCom × vUnCom equals vProd exactly.
        if(p.qty>residual)expanded.push({productId:p.id,name:p.name,qty:p.qty-residual,price:unit/100});
        if(residual)expanded.push({productId:p.id,name:p.name,qty:residual,price:(unit+1)/100});
      }
      if(expanded.reduce((sum,p)=>sum+cents(p.price*p.qty),0)!==cents(line.price*line.qty))throw new Error('rateio não fecha com o preço vendido.');
      items.push(...expanded);
      summaries.push({name:line.name,components:parts.map((p,i)=>({name:p.name,qty:p.qty,total:values[i]!/100}))});
    } catch (e) { errors.push(line.name+': '+(e instanceof Error?e.message:'composição fiscal inválida.')); }
  }
  return {errors, summaries, order:{...order,items}};
}
