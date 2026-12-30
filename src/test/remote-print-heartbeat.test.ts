import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {startRemotePrintSession,processCentralPrint} from '@/lib/remote-print-station';
const mocks=vi.hoisted(()=>({rpc:vi.fn(),ready:vi.fn(),print:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc}}));
vi.mock('@/lib/native-print',()=>({isNativePrintStation:()=>true,nativePrinterReady:mocks.ready,bindNativeWake:()=>()=>{}}));
vi.mock('@/services/thermalPrinter',()=>({printCentralJob:mocks.print}));
const token='10000000-0000-0000-0000-000000000003';
beforeEach(()=>{vi.useFakeTimers();mocks.rpc.mockReset();mocks.ready.mockReset();mocks.print.mockReset();window.localStorage.setItem('ultrabrasa-print-station-token',token);});
afterEach(()=>{window.localStorage.removeItem('ultrabrasa-print-station-token');vi.useRealTimers();});
describe('native print connection is independent from printer and queue',()=>{
 it('announces connection without claiming work until the Windows printer is ready',async()=>{
  mocks.ready.mockResolvedValue(false);
  mocks.rpc.mockImplementation(async(name:string)=>({data:name==='pdv_ping_print_station'?true:{active:true},error:null}));
  const stop=startRemotePrintSession(true);
  try{
   await vi.advanceTimersByTimeAsync(16000);
   expect(mocks.rpc).toHaveBeenCalledWith('pdv_ping_print_station',{_token:token});
   expect(mocks.rpc.mock.calls.every(([name])=>name==='pdv_ping_print_station')).toBe(true);
   expect(mocks.print).not.toHaveBeenCalled();
   mocks.ready.mockResolvedValue(true);
   await vi.advanceTimersByTimeAsync(5000);
   expect(mocks.rpc).toHaveBeenCalledWith('pdv_claim_print',{_token:token});
   expect(mocks.print).not.toHaveBeenCalled();
  }finally{stop();}
  const calls=mocks.rpc.mock.calls.length;await vi.advanceTimersByTimeAsync(60000);expect(mocks.rpc).toHaveBeenCalledTimes(calls);
 });
 it('times out a stalled claim without ever falling back to a physical print',async()=>{
  mocks.rpc.mockImplementation(()=>new Promise(()=>{}));
  const print=vi.fn();
  const result=processCentralPrint(token,print,()=>true).catch(e=>e);
  await vi.advanceTimersByTimeAsync(15000);
  expect(await result).toBeInstanceOf(Error);expect(print).not.toHaveBeenCalled();
 });
});
