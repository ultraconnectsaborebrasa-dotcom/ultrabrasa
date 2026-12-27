import type { Order, State } from './pdv-store';
import { mergeSnapshot } from './pdv-sync';

type Dict = Record<string, unknown>;
const record = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v);
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const revision = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function ids(v: unknown): v is string[] {
  return Array.isArray(v) && v.every(id) && new Set(v).size === v.length;
}
function isOrder(v: unknown): v is Order {
  return record(v) && id(v['id']) && Array.isArray(v['items']) && Array.isArray(v['payments'])
    && typeof v['status'] === 'string' && typeof v['createdAt'] === 'number' && Number.isFinite(v['createdAt'])
    && typeof v['number'] === 'number' && Number.isFinite(v['number']);
}

/**
 * Transport decoder: no network calls or writes.
 * null means discard the delta and request the canonical full snapshot.
 * Only a confirmed immutable base snapshot may be passed by the caller.
 */
export function applyPdvDelta(base: State, baseRevision: number, input: unknown): {state: State; revision: number} | null {
  if (!record(input) || !revision(baseRevision) || !revision(input['baseRevision'])
      || input['baseRevision'] !== baseRevision || !revision(input['revision']) || input['revision'] <= baseRevision) return null;
  const {orderIds, removedIds, upserts, shared} = input;
  if (!ids(orderIds) || !ids(removedIds) || !Array.isArray(upserts) || !upserts.every(isOrder)
      || !record(shared) || 'orders' in shared || 'draft' in shared) return null;
  if (!Array.isArray(base.orders) || !base.orders.every(isOrder)) return null;
  const old = new Map(base.orders.map(o => [o.id, o]));
  if (old.size !== base.orders.length) return null;
  const removed = new Set(removedIds), finalIds = new Set(orderIds);
  // Every disappearance must be explicit, and removed IDs must have existed.
  if (removedIds.some(i => !old.has(i) || finalIds.has(i))) return null;
  if (base.orders.some(o => !finalIds.has(o.id) && !removed.has(o.id))) return null;
  const updates = new Map<string, Order>();
  for (const o of upserts) {
    if (updates.has(o.id) || !finalIds.has(o.id) || removed.has(o.id)) return null;
    updates.set(o.id, o);
  }
  const orders: Order[] = [];
  for (const i of orderIds) {
    const o = updates.get(i) ?? old.get(i);
    if (!o) return null;
    orders.push(o);
  }
  // The shared envelope is a complete projection, not a patch of settings/stock/cash.
  if (!Array.isArray(shared['products']) || !record(shared['cash']) || !record(shared['settings'])
      || typeof shared['nextNumber'] !== 'number' || !Number.isFinite(shared['nextNumber'])) return null;
  const merged = mergeSnapshot(base, { data: {...shared, orders}, revision: input['revision'] }, baseRevision);
  return merged ? {state: merged, revision: input['revision']} : null;
}

export type PdvInventory = [string,string][];
export type PdvDeltaBaseline = {state:State;revision:number;inventory:PdvInventory};
function inventory(v:unknown, expectedIds:string[]):v is PdvInventory {
  return Array.isArray(v) && v.length===expectedIds.length && v.length<=5000 &&
    v.every((pair,i)=>Array.isArray(pair)&&pair.length===2&&pair[0]===expectedIds[i]&&
      typeof pair[1]==='string'&&/^[0-9a-f]{64}$/.test(pair[1])) &&
    new Set(expectedIds).size===expectedIds.length;
}
/** A complete RPC response is accepted only if its inventory matches the reconstructed order sequence. */
export function decodePdvSyncResponse(current:State, base:PdvDeltaBaseline|null, minimumRevision:number, input:unknown):PdvDeltaBaseline|null {
  if (!record(input)||!revision(input['revision'])||input['revision']<minimumRevision) return null;
  const rev=input['revision'];
  if(input['kind']==='full'){
    if(!record(input['data'])||'draft' in input['data'])return null;
    const state=mergeSnapshot(current,{data:input['data'],revision:rev},rev-1);
    if(!state||!state.orders.every(isOrder)||!inventory(input['inventory'],state.orders.map(o=>o.id)))return null;
    return {state,revision:rev,inventory:input['inventory']};
  }
  if(input['kind']!=='delta'||!base||!inventory(base.inventory,base.state.orders.map(o=>o.id)))return null;
  const result=applyPdvDelta(base.state,base.revision,input);
  if(!result||!Array.isArray(input['upserts'])||!input['upserts'].every(isOrder)
    ||!inventory(input['updatedHashes'],input['upserts'].map(o=>o.id)))return null;
  const hashes=new Map<string,string>(base.inventory);
  for(const [key,hash] of input['updatedHashes'])hashes.set(key,hash);
  const next:PdvInventory=[];
  for(const order of result.state.orders){const hash=hashes.get(order.id);if(!hash)return null;next.push([order.id,hash]);}
  return {state:{...result.state,draft:current.draft},revision:rev,inventory:next};
}
