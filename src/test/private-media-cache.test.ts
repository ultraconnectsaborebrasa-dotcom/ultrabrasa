import {describe,it,expect,vi} from 'vitest';
import {createMediaCache} from '@/lib/private-media-cache';
describe('bounded private media cache',()=>{
 it('releases old idle URLs, while never revoking mounted media',()=>{
  let n=0;const revoke=vi.fn();const cache=createMediaCache(()=>String(++n),revoke,2,10);
  const a=cache.store('a',new Blob(['1234']),cache.epoch())!;
  const b=cache.store('b',new Blob(['1234']),cache.epoch())!;b.release();
  const c=cache.store('c',new Blob(['1234']),cache.epoch())!;
  expect(revoke).toHaveBeenCalledWith(b.url);expect(revoke).not.toHaveBeenCalledWith(a.url);
  a.release();c.release();expect(cache.stats()).toEqual({entries:2,bytes:8});
 });
 it('drops oversized blobs after last viewer closes, and invalidates in-flight results at logout',()=>{
  const revoke=vi.fn(),create=vi.fn(()=> 'blob:1'),cache=createMediaCache(create,revoke,2,3);
  const epoch=cache.epoch();const a=cache.store('a',new Blob(['1234']),epoch)!;
  expect(revoke).not.toHaveBeenCalled();a.release();expect(revoke).toHaveBeenCalledWith(a.url);
  cache.clear();expect(cache.store('old',new Blob(['a']),epoch)).toBeNull();
  expect(create).toHaveBeenCalledTimes(1);
 });
 it('shares a cached blob without extra object URLs and clears all at session end',()=>{
  const revoke=vi.fn(),create=vi.fn(()=> 'blob:same'),cache=createMediaCache(create,revoke);
  const a=cache.store('x',new Blob(['a']),cache.epoch())!;
  const b=cache.store('x',new Blob(['a']),cache.epoch())!;
  expect(a.url).toBe(b.url);expect(create).toHaveBeenCalledTimes(1);
  cache.clear();a.release();b.release();expect(cache.stats()).toEqual({entries:0,bytes:0});expect(revoke).toHaveBeenCalledTimes(1);
 });
});
