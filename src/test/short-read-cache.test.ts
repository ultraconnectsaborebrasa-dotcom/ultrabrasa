import {describe,expect,it,vi} from 'vitest';
import {createShortReadCache} from '../lib/short-read-cache';
describe('public catalog short read cache',()=>{
 it('coalesces simultaneous reads and expires after the short TTL',async()=>{
  let now=0;
  const load=vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second');
  const read=createShortReadCache(load,3000,()=>now);
  expect(await Promise.all([read(),read(),read()])).toEqual(['first','first','first']);
  expect(load).toHaveBeenCalledTimes(1);
  now=2999;expect(await read()).toBe('first');
  now=3000;expect(await read()).toBe('second');expect(load).toHaveBeenCalledTimes(2);
 });
 it('does not cache errors or reuse expired data after a failed read',async()=>{
  let now=0;
  const load=vi.fn().mockResolvedValueOnce('old').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce('fresh');
  const read=createShortReadCache(load,3000,()=>now);
  expect(await read()).toBe('old');now=3000;
  await expect(read()).rejects.toThrow('offline');
  expect(await read()).toBe('fresh');
 });
});

import {createPublicCatalogPeerRead} from '../lib/public-catalog-peer';
describe('public catalog peer reads',()=>{
 const catalog={stockExhausted:false,products:[],settings:null,dailyOffer:null};
 it('uses a fresh peer result without waiting, and expires it without rebroadcasting',async()=>{
  let now=1000;
  let onMessage: ((event:MessageEvent)=>void)|undefined;
  const peer={postMessage:vi.fn(),addEventListener:(_type:string,fn:unknown)=>{onMessage=fn as typeof onMessage;}};
  const load=vi.fn().mockResolvedValue(catalog);
  const read=createPublicCatalogPeerRead(load,()=>peer,()=>now);
  await read();
  onMessage?.({data:{started:1000,catalog:{...catalog,stockExhausted:true}}} as MessageEvent);
  now=1500;
  expect((await read()).stockExhausted).toBe(true);
  expect(load).toHaveBeenCalledTimes(1);
  expect(peer.postMessage).toHaveBeenCalledTimes(1);
  now=2000;
  expect((await read()).stockExhausted).toBe(false);
  expect(load).toHaveBeenCalledTimes(2);
 });
 it('continues with original reads when the browser channel is unavailable',async()=>{
  const load=vi.fn().mockResolvedValue(catalog);
  const read=createPublicCatalogPeerRead(load,()=>{throw Error('unavailable');});
  expect(await read()).toEqual(catalog);
  expect(await read()).toEqual(catalog);
  expect(load).toHaveBeenCalledTimes(2);
 });
});
