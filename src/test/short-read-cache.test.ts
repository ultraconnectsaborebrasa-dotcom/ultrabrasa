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
