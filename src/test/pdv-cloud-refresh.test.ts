import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  read: vi.fn(), rpc:vi.fn(), selects: [] as string[], subscribed: undefined as ((s: string) => void) | undefined,
  event: undefined as ((p: { new: unknown }) => void) | undefined,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  rpc: (name:string,args:unknown)=>name==='ultrabrasa_read_pdv_delta_v1'?{abortSignal:(signal:AbortSignal)=>mocks.rpc(name,args,signal)}:mocks.rpc(name,args),
  from: () => ({ select: (columns: string) => {
    mocks.selects.push(columns);
    return { eq: () => ({ maybeSingle: () => mocks.read(columns), abortSignal:(signal:AbortSignal)=>({maybeSingle:()=>mocks.read(columns,signal)}) }) };
  } }),
  channel: () => ({ on: (_event: unknown, _filter: unknown, callback: typeof mocks.event) => {
    mocks.event = callback;
    return { subscribe: (callback: typeof mocks.subscribed) => { mocks.subscribed = callback; return {}; } };
  } }),
  removeChannel: vi.fn(),
} }));
vi.mock('@/lib/order-alerts', () => ({ loadOrderAlerts: vi.fn() }));
vi.mock('@/services/thermalPrinter', () => ({ printOrder: vi.fn(), printerPreferences: { autoPrintEnabled: false } }));

describe('PDV lightweight refresh', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); mocks.selects = []; mocks.read.mockReset(); mocks.rpc.mockReset(); window.localStorage.removeItem('ultrabrasa-pdv-delta-v1'); });
  afterEach(() => { window.localStorage.removeItem('ultrabrasa-pdv-delta-v1'); vi.useRealTimers(); });
  async function start() {
    const store = await import('@/lib/pdv-store');
    const snapshot = { data: store.getState(), revision: 10 };
    mocks.read.mockResolvedValue({ data: snapshot, error: null });
    const cloud = await import('@/lib/pdv-cloud');
    await cloud.openCloud();
    mocks.selects = [];
    const stop = cloud.watchCloud();
    return { stop, snapshot };
  }
  it('edits draft without serializing or saving the shared history',async()=>{
    const store=await import('@/lib/pdv-store');
    const history=store.getState().orders.slice();
    const serialize=vi.fn(()=>[]);
    Object.defineProperty(history,'toJSON',{value:serialize});
    store.replaceState({...store.getState(),orders:history});
    const persist=vi.fn().mockResolvedValue(undefined);
    store.configurePersistence(persist);
    store.updateDraft({customer:'Synthetic customer'});
    expect(store.getState().draft.customer).toBe('Synthetic customer');
    expect(store.getState().orders).toBe(history);
    expect(serialize).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();
    store.configurePersistence(null);
  });
  it('manual revision probe aborts on timeout without retrying a write',async()=>{
    const cloud=await import('@/lib/pdv-cloud');
    mocks.read.mockImplementation((_columns:string,signal:AbortSignal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve({data:null,error:{message:'timeout'}}),{once:true})));
    const result=cloud.refreshCloud().catch(e=>e);
    await vi.advanceTimersByTimeAsync(15000);
    expect(await result).toMatchObject({message:'timeout'});
    expect(mocks.rpc).not.toHaveBeenCalled();
  });
  it('manual refresh does not download unchanged history', async () => {
    const {stop}=await start();
    const cloud=await import('@/lib/pdv-cloud');
    mocks.read.mockResolvedValue({data:{revision:10},error:null});
    await cloud.refreshCloud();
    expect(mocks.selects).toEqual(['revision']);
    stop();
  });
  it('manual refresh downloads a changed snapshot and preserves the draft', async () => {
    const {stop,snapshot}=await start();
    const cloud=await import('@/lib/pdv-cloud');const store=await import('@/lib/pdv-store');
    store.replaceState({...store.getState(),draft:{...store.getState().draft,customer:'local'}});
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:11}:{...snapshot,data:{...snapshot.data,nextNumber:9876},revision:11},error:null}));
    await cloud.refreshCloud();
    expect(mocks.selects).toEqual(['revision','data,revision']);
    expect(store.getState().nextNumber).toBe(9876);
    expect(store.getState().draft.customer).toBe('local');
    stop();
  });
  it('initial open still downloads the snapshot even when revision is known',async()=>{
    const {stop,snapshot}=await start();
    const cloud=await import('@/lib/pdv-cloud');
    mocks.read.mockResolvedValue({data:snapshot,error:null});
    await cloud.openCloud();
    expect(mocks.selects).toEqual(['data,revision']);
    stop();
  });
  it('manual refresh reports network errors without replacing the state',async()=>{
    const {stop}=await start();
    const cloud=await import('@/lib/pdv-cloud');const store=await import('@/lib/pdv-store');const before=store.getState();
    mocks.read.mockResolvedValue({data:null,error:{message:'network'}});
    await expect(cloud.refreshCloud()).rejects.toMatchObject({message:'network'});
    expect(store.getState()).toBe(before);
    stop();
  });
  it('does not download the full state on unchanged revision', async () => {
    const { stop } = await start();
    mocks.read.mockResolvedValue({ data: { revision: 10 }, error: null });
    await vi.advanceTimersByTimeAsync(6000);
    expect(mocks.selects).toEqual(['revision', 'revision']);
    stop();
  });
  it('downloads changed state and preserves the local draft', async () => {
    const { stop, snapshot } = await start();
    const store = await import('@/lib/pdv-store');
    store.replaceState({ ...store.getState(), draft: { ...store.getState().draft, customer: 'Rascunho local' } });
    mocks.read.mockImplementation(async (columns: string) => ({ data: columns === 'revision' ? { revision: 11 } : { ...snapshot, data: { ...snapshot.data, orders: [] }, revision: 11 }, error: null }));
    await vi.advanceTimersByTimeAsync(3000);
    expect(mocks.selects).toEqual(['revision', 'data,revision']);
    expect(store.getState().draft.customer).toBe('Rascunho local');
    stop();
  });
  it('recovers after a transient query failure without requiring a new subscription', async()=>{
    const {stop}=await start();
    const cloud=await import('@/lib/pdv-cloud');const {result,unmount}=renderHook(()=>cloud.useSyncStatus());
    mocks.read.mockResolvedValue({data:{revision:10},error:null});
    await act(async()=>{mocks.subscribed?.('SUBSCRIBED');await vi.advanceTimersByTimeAsync(0);});expect(result.current).toBe('live');
    mocks.read.mockResolvedValue({data:null,error:{message:'network'}});
    await act(async()=>{await vi.advanceTimersByTimeAsync(30000);});expect(result.current).toBe('offline');
    mocks.read.mockResolvedValue({data:{revision:10},error:null});
    await act(async()=>{await vi.advanceTimersByTimeAsync(3000);});expect(result.current).toBe('live');
    unmount();stop();
  });
  it('uses immediate realtime events and 30 second safety reconciliation when healthy', async () => {
    const {stop,snapshot}=await start();
    mocks.read.mockResolvedValue({data:{revision:10},error:null});
    mocks.subscribed?.('SUBSCRIBED');
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.selects).toEqual(['revision']);
    await vi.advanceTimersByTimeAsync(29999);
    expect(mocks.selects).toEqual(['revision']);
    const store=await import('@/lib/pdv-store');
    mocks.event?.({new:{data:{...snapshot.data,nextNumber:12345},revision:11}});
    expect(store.getState().nextNumber).toBe(12345);
    expect(mocks.selects).toEqual(['revision']);
    await vi.advanceTimersByTimeAsync(1);
    expect(mocks.selects).toEqual(['revision','revision']);
    stop();
  });
  it('ignores stale and repeated partial realtime revisions without querying',async()=>{
    const {stop,snapshot}=await start();
    mocks.read.mockResolvedValue({data:{revision:10},error:null});
    mocks.subscribed?.('SUBSCRIBED');await vi.advanceTimersByTimeAsync(0);
    mocks.selects=[];
    mocks.event?.({new:{revision:9}});
    mocks.event?.({new:{revision:10}});
    mocks.event?.({new:{...snapshot,revision:11}});
    mocks.event?.({new:{revision:11}});
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.selects).toEqual([]);
    await vi.advanceTimersByTimeAsync(30000);
    expect(mocks.selects).toEqual(['revision']);
    stop();
  });
  it('reconciles incomplete realtime payloads without waiting for the timer',async()=>{
    const {stop,snapshot}=await start();
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:11}:{...snapshot,data:{...snapshot.data,nextNumber:12346},revision:11},error:null}));
    mocks.event?.({new:{revision:11}});
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.selects).toEqual(['revision','data,revision']);
    const store=await import('@/lib/pdv-store');expect(store.getState().nextNumber).toBe(12346);
    stop();
  });
  it('uses legacy reads by default, without any delta RPC',async()=>{
    const {stop,snapshot}=await start();
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:11}:{...snapshot,revision:11},error:null}));
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(0);
    expect(mocks.rpc).not.toHaveBeenCalled();expect(mocks.selects).toEqual(['revision','data,revision']);
    stop();
  });
  it('bootstraps an inventory then applies a delta without loading complete history',async()=>{
    const {stop,snapshot}=await start();
    const {setPdvDeltaEnabled}=await import('@/lib/pdv-delta-preference');expect(setPdvDeltaEnabled(true)).toBe(true);
    const {draft,...shared}=snapshot.data;void draft;
    const a={id:'one',number:1,type:'Balcão',customer:'Teste',items:[],note:'',discount:0,fee:0,serviceFee:false,payments:[],status:'cozinha',createdAt:1};
    const b={...a,status:'pronto'};const hash='a'.repeat(64),nextHash='b'.repeat(64);
    const {orders,...fields}=shared;void orders;
    mocks.read.mockResolvedValue({data:{revision:11},error:null});
    mocks.rpc.mockResolvedValueOnce({data:{kind:'full',revision:11,data:{...fields,orders:[a]},inventory:[['one',hash]]},error:null});
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(0);
    const store=await import('@/lib/pdv-store');
    store.replaceState({...store.getState(),draft:{...store.getState().draft,customer:'Rascunho'}});
    mocks.read.mockResolvedValue({data:{revision:12},error:null});
    mocks.rpc.mockResolvedValueOnce({data:{kind:'delta',baseRevision:11,revision:12,orderIds:['one'],removedIds:[],upserts:[b],updatedHashes:[['one',nextHash]],shared:{...fields,nextNumber:55}},error:null});
    mocks.event?.({new:{revision:12}});await vi.advanceTimersByTimeAsync(0);
    expect(mocks.rpc.mock.calls[0]?.[1]).toEqual({p_base_revision:0,p_inventory:[]});
    expect(mocks.rpc.mock.calls[1]?.[1]).toEqual({p_base_revision:11,p_inventory:[['one',hash]]});
    expect(mocks.selects).toEqual(['revision','revision']);
    const metrics=(await import('@/lib/pdv-cloud')).getPdvSyncMetrics();
    expect(metrics).toMatchObject({full:1,delta:1,fallback:0,lastFullMs:expect.any(Number),lastDeltaMs:expect.any(Number),lastFullChars:expect.any(Number),lastDeltaChars:expect.any(Number)});
    expect(store.getState().orders).toEqual([b]);expect(store.getState().nextNumber).toBe(55);expect(store.getState().draft.customer).toBe('Rascunho');
    stop();
  });
  it('falls back on missing RPC and cools down for subsequent revisions',async()=>{
    const {stop,snapshot}=await start();
    const {setPdvDeltaEnabled}=await import('@/lib/pdv-delta-preference');setPdvDeltaEnabled(true);
    let rev=11;
    mocks.rpc.mockResolvedValue({data:null,error:{message:'not installed'}});
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:rev}:{...snapshot,revision:rev,data:{...snapshot.data,nextNumber:rev}},error:null}));
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(0);
    rev=12;mocks.event?.({new:{revision:12}});await vi.advanceTimersByTimeAsync(0);
    expect(mocks.rpc).toHaveBeenCalledTimes(1);expect(mocks.selects).toEqual(['revision','data,revision','revision','data,revision']);
    const store=await import('@/lib/pdv-store');expect(store.getState().nextNumber).toBe(12);stop();
  });
  it('rejects malformed delta payload and reads the canonical full snapshot',async()=>{
    const {stop,snapshot}=await start();const {setPdvDeltaEnabled}=await import('@/lib/pdv-delta-preference');setPdvDeltaEnabled(true);
    mocks.rpc.mockResolvedValue({data:{kind:'full',revision:11,data:{...snapshot.data,draft:undefined},inventory:[['unknown','bad']]},error:null});
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:11}:{...snapshot,revision:11,data:{...snapshot.data,nextNumber:321}},error:null}));
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(0);
    const store=await import('@/lib/pdv-store');expect(store.getState().nextNumber).toBe(321);expect(mocks.selects).toEqual(['revision','data,revision']);stop();
  });
  it('does not apply an in-flight RPC after newer realtime state arrives',async()=>{
    const {stop,snapshot}=await start();const {setPdvDeltaEnabled}=await import('@/lib/pdv-delta-preference');setPdvDeltaEnabled(true);
    const {draft,...shared}=snapshot.data;void draft;
    let finish:(v:unknown)=>void=()=>{};
    mocks.rpc.mockImplementation(()=>new Promise(resolve=>{finish=resolve;}));
    mocks.read.mockResolvedValue({data:{revision:11},error:null});
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(0);
    mocks.event?.({new:{revision:12,data:{...snapshot.data,nextNumber:999}}});
    finish({data:{kind:'full',revision:11,data:{...shared,nextNumber:11},inventory:[]},error:null});await vi.advanceTimersByTimeAsync(0);
    const store=await import('@/lib/pdv-store');expect(store.getState().nextNumber).toBe(999);expect(mocks.selects).toEqual(['revision']);stop();
  });
  it('invalidates the inventory after a successful save',async()=>{
    const {stop,snapshot}=await start();const cloud=await import('@/lib/pdv-cloud');const {setPdvDeltaEnabled}=await import('@/lib/pdv-delta-preference');setPdvDeltaEnabled(true);
    const {draft,...shared}=snapshot.data;void draft;
    mocks.read.mockResolvedValue({data:{revision:11},error:null});
    mocks.rpc.mockResolvedValueOnce({data:{kind:'full',revision:11,data:shared,inventory:[]},error:null});
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(0);
    mocks.rpc.mockResolvedValueOnce({data:{revision:12,data:shared},error:null});
    const store=await import('@/lib/pdv-store');await cloud.saveCloud(store.getState());
    mocks.read.mockResolvedValue({data:{revision:13},error:null});
    mocks.rpc.mockResolvedValueOnce({data:{kind:'full',revision:13,data:shared,inventory:[]},error:null});
    mocks.event?.({new:{revision:13}});await vi.advanceTimersByTimeAsync(0);
    expect(mocks.rpc.mock.calls[2]?.[1]).toEqual({p_base_revision:0,p_inventory:[]});stop();
  });
  it('aborts a slow experimental read and falls back',async()=>{
    const {stop,snapshot}=await start();const {setPdvDeltaEnabled}=await import('@/lib/pdv-delta-preference');setPdvDeltaEnabled(true);
    mocks.rpc.mockImplementation((_name:unknown,_args:unknown,signal:AbortSignal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('aborted')),{once:true})));
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:11}:{...snapshot,revision:11},error:null}));
    mocks.event?.({new:{revision:11}});await vi.advanceTimersByTimeAsync(8000);
    expect(mocks.selects).toEqual(['revision','data,revision']);stop();
  });
  it('cancels hung revision reads and resumes with backoff',async()=>{
    const {stop}=await start();
    mocks.read.mockImplementationOnce((_columns:string,signal:AbortSignal)=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('timeout')),{once:true})));
    mocks.read.mockResolvedValue({data:{revision:10},error:null});
    await vi.advanceTimersByTimeAsync(18000);expect(mocks.selects).toEqual(['revision']);
    await vi.advanceTimersByTimeAsync(3000);expect(mocks.selects).toEqual(['revision','revision']);stop();
  });
  it('does not overlap slow reads or poll after unmount', async () => {
    const { stop } = await start();
    mocks.read.mockImplementation(() => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(9000);
    expect(mocks.selects).toEqual(['revision']);
    stop();
    await vi.advanceTimersByTimeAsync(6000);
    expect(mocks.selects).toEqual(['revision']);
  });
});