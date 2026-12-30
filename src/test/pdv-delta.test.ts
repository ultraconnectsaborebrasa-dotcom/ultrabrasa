import { describe, expect, it } from 'vitest';
import { applyPdvDelta, decodePdvSyncResponse } from '@/lib/pdv-delta';
import type { Order, State } from '@/lib/pdv-store';

const order = (id: string, status: Order['status']='cozinha'): Order => ({
 id,number:1,type:'Balcão',customer:'Teste',items:[],note:'',discount:0,fee:0,serviceFee:false,payments:[],status,createdAt:1,
});
const a=order('a'),b=order('b'),c=order('c');
const shared={products:[],cash:{open:false,initial:0,moves:[]},settings:{storeName:'Teste',categories:[],paymentMethods:[],serviceFeePct:0,deliveryFee:0,dailyGoal:0,maxDiscountPct:0},nextNumber:2};
const base:State={...shared,orders:[a,b],draft:{type:'Balcão',customer:'Meu rascunho',items:[],note:'',discount:0,fee:0,serviceFee:false}};
const change={baseRevision:4,revision:6,orderIds:['b','a','c'],removedIds:[],upserts:[order('b','pronto'),c],shared:{...shared,nextNumber:3}};
describe('experimental PDV delta decoder',()=>{
 it('reconstructs exact order and changes across revisions, preserves draft and immutable base',()=>{
  const result=applyPdvDelta(base,4,change);
  expect(result).toEqual({revision:6,state:{...change.shared,orders:[change.upserts[0],a,c],draft:base.draft}});
  expect(base.orders).toEqual([a,b]);
  expect(result?.state.draft).toBe(base.draft);
 });
 it('permits only explicit removals and rejects accidental disappearance',()=>{
  const removed={...change,orderIds:['a'],upserts:[],removedIds:['b']};
  expect(applyPdvDelta(base,4,removed)?.state.orders).toEqual([a]);
  expect(applyPdvDelta(base,4,{...removed,removedIds:[]})).toBeNull();
  expect(applyPdvDelta(base,4,{...removed,removedIds:['b','missing']})).toBeNull();
 });
 it('rejects stale, reversed and mismatched revisions',()=>{
  expect(applyPdvDelta(base,5,change)).toBeNull();
  expect(applyPdvDelta(base,4,{...change,revision:4})).toBeNull();
  expect(applyPdvDelta(base,4,{...change,revision:4.5})).toBeNull();
 });
 it('rejects duplicate, unknown and missing IDs',()=>{
  expect(applyPdvDelta(base,4,{...change,orderIds:['b','a','c','c']})).toBeNull();
  expect(applyPdvDelta(base,4,{...change,orderIds:['b','a','c','missing']})).toBeNull();
  expect(applyPdvDelta(base,4,{...change,upserts:[...change.upserts,c]})).toBeNull();
  expect(applyPdvDelta(base,4,{...change,upserts:[...change.upserts,order('other')]})).toBeNull();
 });
 it('rejects malformed or partial shared state and incoming draft',()=>{
  expect(applyPdvDelta(base,4,{...change,shared:{products:[]}})).toBeNull();
  expect(applyPdvDelta(base,4,{...change,shared:{...shared,draft:{}}})).toBeNull();
  expect(applyPdvDelta(base,4,{...change,upserts:[{id:'b'}]})).toBeNull();
  expect(applyPdvDelta(base,4,null)).toBeNull();
 });
 it('supports changing shared state with no order changes',()=>{
  expect(applyPdvDelta(base,4,{...change,orderIds:['a','b'],upserts:[],shared:{...shared,nextNumber:9}})?.state).toEqual({...base,nextNumber:9});
 });
});

describe('RPC inventory validation',()=>{
 const h='a'.repeat(64),h2='b'.repeat(64);
 it('validates the full snapshot and rejects foreign order inventory or a stale revision',()=>{
  const wire={kind:'full',revision:4,data:{...shared,orders:[a,b]},inventory:[['a',h],['b',h]]};
  expect(decodePdvSyncResponse(base,null,4,wire)?.state).toEqual(base);
  expect(decodePdvSyncResponse(base,null,5,wire)).toBeNull();
  expect(decodePdvSyncResponse(base,null,4,{...wire,inventory:[['b',h],['a',h]]})).toBeNull();
  expect(decodePdvSyncResponse(base,null,4,{...wire,inventory:[['a','bad'],['b',h]]})).toBeNull();
 });
 it('rebuilds next inventory from changed hashes and the previous confirmed baseline',()=>{
  const baseline={state:base,revision:4,inventory:[['a',h],['b',h]] as [string,string][]};
  const wire={...change,kind:'delta',updatedHashes:[['b',h2],['c',h2]]};
  expect(decodePdvSyncResponse(base,baseline,6,wire)?.inventory).toEqual([['b',h2],['a',h],['c',h2]]);
  expect(decodePdvSyncResponse(base,baseline,6,{...wire,updatedHashes:[['b',h2]]})).toBeNull();
  expect(decodePdvSyncResponse(base,baseline,6,{...wire,updatedHashes:[['a',h2],['c',h2]]})).toBeNull();
  expect(decodePdvSyncResponse(base,null,6,wire)).toBeNull();
 });
});

// Synthetic history bigger than the current production history; never connects to the database.
describe('incremental transport under repeated large histories',()=>{
 it('reconstructs 2,000 orders through 30 sequential revisions and keeps the local draft',()=>{
  const orders=Array.from({length:2000},(_,i)=>order('synthetic-'+i));
  let expected:State={...base,orders};
  let state=expected;
  let version=1;
  for(let i=0;i<30;i++){
   const index=(i*67)%orders.length;
   const replacement={...expected.orders[index]!,status:'pronto' as const,note:'synthetic '+i};
   const nextOrders=expected.orders.map((o,j)=>j===index?replacement:o);
   const payload={baseRevision:version,revision:version+1,orderIds:nextOrders.map(o=>o.id),removedIds:[],upserts:[replacement],shared:{...shared,nextNumber:version+1}};
   const result=applyPdvDelta(state,version,payload);
   expect(result).not.toBeNull();expected={...expected,nextNumber:version+1,orders:nextOrders};
   expect(result?.state).toEqual(expected);expect(result?.state.draft).toBe(base.draft);
   state=result!.state;version++;
  }
 });
});
