import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readDevicePrintStatus,claimDevicePrint,pingDevicePrint,finishDevicePrint} from '@/lib/device-print-access';
import {processCentralPrint} from '@/lib/remote-print-station';
const mocks=vi.hoisted(()=>({native:vi.fn(),rpc:vi.fn(),fetch:vi.fn()}));
vi.mock('@/lib/native-print',()=>({isNativePrintStation:mocks.native,nativePrinterReady:vi.fn(),bindNativeWake:()=>()=>{}}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc:mocks.rpc}}));
vi.mock('@/services/thermalPrinter',()=>({printCentralJob:vi.fn()}));
const token='10000000-0000-0000-0000-000000000004';
const job={id:'job',lease:'lease',target:'kitchen',order:{id:'o',items:[]},pct:0,deviceReceipt:{delivery:null,qrCode:null}} as unknown as Parameters<typeof finishDevicePrint>[1];
function answer(body:unknown){return {ok:true,text:async()=>JSON.stringify(body)};}
beforeEach(()=>{vi.stubEnv('VITE_SUPABASE_URL','https://test.invalid');vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY','sb_publishable_test');vi.stubGlobal('fetch',mocks.fetch);mocks.fetch.mockReset();mocks.rpc.mockReset();mocks.native.mockReturnValue(true);});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
describe('native device credential, without PDV account',()=>{
 it('uses only the public project key and the opaque device token in the request body',async()=>{
  mocks.fetch.mockResolvedValue(answer({active:true,pending:1,review:0}));
  expect(await readDevicePrintStatus(token)).toEqual({active:true,pending:1,review:0});
  expect(mocks.fetch).toHaveBeenCalledWith('https://test.invalid/rest/v1/rpc/pdv_device_print_status',expect.objectContaining({method:'POST',headers:{'Content-Type':'application/json',apikey:'sb_publishable_test'},body:JSON.stringify({_token:token}),credentials:'omit'}));
  expect(mocks.rpc).not.toHaveBeenCalled();
 });
 it('never calls device RPC from normal browser context',async()=>{
  mocks.native.mockReturnValue(false);await expect(claimDevicePrint(token)).rejects.toThrow('Windows');expect(mocks.fetch).not.toHaveBeenCalled();
 });
 it('distinguishes transient errors from revoked credentials',async()=>{
  mocks.fetch.mockResolvedValueOnce({ok:false}).mockResolvedValueOnce(answer(false));
  await expect(pingDevicePrint(token)).rejects.toThrow('reconectar');
  expect(await pingDevicePrint(token)).toBe(false);
 });
 it('claims and confirms via device-only RPCs and never logs into PDV',async()=>{
  mocks.fetch.mockResolvedValueOnce(answer({active:true,job})).mockResolvedValueOnce(answer(null));
  const print=vi.fn().mockResolvedValue(undefined);
  expect(await processCentralPrint(token,print,()=>true,true)).toBe('printed');
  expect(print).toHaveBeenCalledTimes(1);expect(mocks.rpc).not.toHaveBeenCalled();
  expect(mocks.fetch).toHaveBeenLastCalledWith('https://test.invalid/rest/v1/rpc/pdv_device_finish_print',expect.objectContaining({body:JSON.stringify({_token:token,_job:'job',_lease:'lease',_outcome:'submitted'})}));
 });
 it('never prints on revoked credential or lost claim',async()=>{
  mocks.fetch.mockResolvedValueOnce(answer({active:false})).mockRejectedValueOnce(new Error('offline'));
  const print=vi.fn();
  expect(await processCentralPrint(token,print,()=>true,true)).toBe('revoked');
  await expect(processCentralPrint(token,print,()=>true,true)).rejects.toThrow('offline');
  expect(print).not.toHaveBeenCalled();
 });
});
