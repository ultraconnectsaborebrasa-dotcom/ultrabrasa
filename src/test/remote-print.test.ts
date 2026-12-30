import { beforeEach,describe,it,expect,vi } from 'vitest';
import { attachPrintClient,routeOrderPrint,isWindowsPrintTerminal } from '@/lib/remote-print';
import { processCentralPrint } from '@/lib/remote-print-station';
const {rpc}=vi.hoisted(()=>({rpc:vi.fn()}));
vi.mock('@/integrations/supabase/client',()=>({supabase:{rpc}}));
vi.mock('@/services/thermalPrinter',()=>({printCentralJob:vi.fn()}));
const job={id:'job',lease:'lease',target:'kitchen',order:{id:'o',items:[]},pct:0};
beforeEach(()=>rpc.mockReset());
describe('remote station',()=>{
 it('never sends anonymous/local-context printing to a remote queue',async()=>{
  expect(await routeOrderPrint('o','kitchen',true)).toBe('local');expect(rpc).not.toHaveBeenCalled();
 });
 it('routes manual printing using only server order ID and target',async()=>{
  const off=attachPrintClient();
  try{rpc.mockResolvedValue({data:{mode:'central'},error:null});
   expect(await routeOrderPrint('order','kitchen',false)).toBe('central');
   expect(rpc).toHaveBeenCalledWith('pdv_route_print',{_order_id:'order',_target:'kitchen',_automatic:false,_request:expect.any(String)});
  }finally{off();}
 });
 it('keeps local mode if the server explicitly disables the central',async()=>{
  const off=attachPrintClient();try{rpc.mockResolvedValue({data:{mode:'local'},error:null});expect(await routeOrderPrint('o','cashier',false)).toBe('local');}finally{off();}
 });
 it('does not fall back locally after an ambiguous request',async()=>{
  const off=attachPrintClient();try{rpc.mockResolvedValue({error:{message:'Timeout'}});await expect(routeOrderPrint('o','cashier',false)).rejects.toThrow('Timeout');}finally{off();}
 });
 it('supports kiosk Windows browsers, not mobile or Electron without kiosk printing',()=>{
  expect(isWindowsPrintTerminal('Mozilla Windows NT 10.0 Chrome/150.0')).toBe(true);
  expect(isWindowsPrintTerminal('Windows NT Chrome/150.0 Electron/25.0')).toBe(false);
  expect(isWindowsPrintTerminal('Android Mobile Chrome/150.0')).toBe(false);
 });
 it('claims one job then acknowledges only after output',async()=>{
  const printer=vi.fn().mockResolvedValue(undefined);
  rpc.mockResolvedValueOnce({data:{active:true,job},error:null}).mockResolvedValueOnce({data:null,error:null});
  expect(await processCentralPrint('token',printer,()=>true)).toBe('printed');
  expect(printer).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenLastCalledWith('pdv_finish_print',{_token:'token',_job:'job',_lease:'lease',_outcome:'submitted'});
 });
 it('marks unconfirmed output as review, never sending it twice',async()=>{
  const printer=vi.fn().mockRejectedValue(new Error('paper'));
  rpc.mockResolvedValueOnce({data:{active:true,job},error:null}).mockResolvedValueOnce({data:null,error:null});
  await processCentralPrint('token',printer,()=>true);
  expect(printer).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenLastCalledWith('pdv_finish_print',{_token:'token',_job:'job',_lease:'lease',_outcome:'needs_review'});
 });
 it('does not print if the session is terminated before dispatch',async()=>{
  const printer=vi.fn();rpc.mockResolvedValueOnce({data:{active:true,job},error:null}).mockResolvedValueOnce({data:null,error:null});
  await processCentralPrint('token',printer,()=>false);expect(printer).not.toHaveBeenCalled();
 });
 it('ack failure is never retried as another physical print',async()=>{
  const printer=vi.fn().mockResolvedValue(undefined);
  rpc.mockResolvedValueOnce({data:{active:true,job},error:null}).mockResolvedValueOnce({error:{message:'offline'}});
  await expect(processCentralPrint('token',printer,()=>true)).rejects.toThrow('offline');
  expect(printer).toHaveBeenCalledTimes(1);
 });
});
