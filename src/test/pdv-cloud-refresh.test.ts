import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mocks = vi.hoisted(() => ({
  read: vi.fn(), selects: [] as string[], subscribed: undefined as ((s: string) => void) | undefined,
  event: undefined as ((p: { new: unknown }) => void) | undefined,
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: {
  from: () => ({ select: (columns: string) => {
    mocks.selects.push(columns);
    return { eq: () => ({ maybeSingle: () => mocks.read(columns) }) };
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
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); mocks.selects = []; mocks.read.mockReset(); });
  afterEach(() => { vi.useRealTimers(); });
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
  it('reconciles incomplete realtime payloads without waiting for the timer',async()=>{
    const {stop,snapshot}=await start();
    mocks.read.mockImplementation(async(columns:string)=>({data:columns==='revision'?{revision:11}:{...snapshot,data:{...snapshot.data,nextNumber:12346},revision:11},error:null}));
    mocks.event?.({new:{revision:11}});
    await vi.advanceTimersByTimeAsync(0);
    expect(mocks.selects).toEqual(['revision','data,revision']);
    const store=await import('@/lib/pdv-store');expect(store.getState().nextNumber).toBe(12346);
    stop();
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