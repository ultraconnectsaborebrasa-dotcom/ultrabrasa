import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bindNativeWake,isNativePrintStation,nativePrinterReady,printNativeReceipt } from '@/lib/native-print';
import { printBrowserReceipt } from '@/services/browserPrinter';
type Listener=(event:{data:unknown})=>void;
const listeners=new Set<Listener>();
const reply=(data:unknown)=>{for(const fn of listeners)fn({data});};
const post=vi.fn();
beforeEach(()=>{
 window.history.replaceState({},'', '/print-station');
 Object.defineProperty(window,'__ultrabrasaPrintV1',{value:true,configurable:true});
 Object.defineProperty(window,'chrome',{value:{webview:{postMessage:post,addEventListener:(_:string,fn:Listener)=>listeners.add(fn),removeEventListener:(_:string,fn:Listener)=>listeners.delete(fn)}}, configurable:true});
 post.mockReset();
});
afterEach(()=>{
 listeners.clear();document.body.innerHTML='';window.history.replaceState({},'','/');
 Reflect.deleteProperty(window,'__ultrabrasaPrintV1');Reflect.deleteProperty(window,'chrome');
});
describe('Ultrabrasa Print native station',()=>{
 it('requires host bridge and dedicated path',()=>{
  expect(isNativePrintStation()).toBe(true);
  window.history.replaceState({},'','/');expect(isNativePrintStation()).toBe(false);
 });
 it('reports selected Windows printer availability, not claimed paper output',async()=>{
  post.mockImplementation(m=>reply({id:m.id,ok:true,ready:false}));
  expect(await nativePrinterReady()).toBe(false);
 });
 it('prints through native Windows bridge without browser dialog',async()=>{
  post.mockImplementation(m=>reply({id:m.id,ok:true}));
  await printBrowserReceipt('COMANDA Nº 03\nTOTAL: R$ 19,90',80);
  expect(post).toHaveBeenCalledTimes(1);
  expect(post).toHaveBeenCalledWith(expect.objectContaining({action:'print',paperWidth:80,html:expect.stringContaining('TOTAL: R$ 19,90')}));
  expect(document.querySelector('iframe')).toBeNull();
 });
 it('rejects failure without browser fallback and removes prepared receipt',async()=>{
  post.mockImplementation(m=>reply({id:m.id,ok:false,error:'Sem impressora'}));
  await expect(printBrowserReceipt('COMANDA Nº 03',80)).rejects.toThrow('Sem impressora');
  expect(post).toHaveBeenCalledTimes(1);
  expect(document.querySelector('iframe')).toBeNull();
 });
 it('ignores an unrelated response and binds only native wake events',async()=>{
  const wake=vi.fn(),stop=bindNativeWake(wake);
  post.mockImplementation(m=>{reply({id:'unrelated',ok:false});reply({event:'wake'});reply({id:m.id,ok:true});});
  await printNativeReceipt('<html></html>',80);expect(wake).toHaveBeenCalledTimes(1);
  stop();reply({event:'wake'});expect(wake).toHaveBeenCalledTimes(1);
 });
});
