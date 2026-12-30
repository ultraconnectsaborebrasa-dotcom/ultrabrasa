import { afterEach, describe, expect, it, vi } from 'vitest';
import { watchPublicCatalogClock } from '@/lib/public-catalog-clock';

afterEach(()=>{vi.useRealTimers();});
describe('public catalog clock',()=>{
 it('pauses when hidden, refreshes immediately on return and cleans up',()=>{
  vi.useFakeTimers();
  const visibility=Object.assign(new EventTarget(),{hidden:false});
  const update=vi.fn();const stop=watchPublicCatalogClock(update,visibility);
  expect(update).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(30000);expect(update).toHaveBeenCalledTimes(2);
  visibility.hidden=true;visibility.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(300000);expect(update).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
  visibility.hidden=false;visibility.dispatchEvent(new Event('visibilitychange'));
  expect(update).toHaveBeenCalledTimes(3);
  vi.advanceTimersByTime(30000);expect(update).toHaveBeenCalledTimes(4);
  stop();visibility.dispatchEvent(new Event('visibilitychange'));vi.advanceTimersByTime(60000);
  expect(update).toHaveBeenCalledTimes(4);expect(vi.getTimerCount()).toBe(0);
 });
 it('initializes even in a hidden tab, but does not start a timer until visible',()=>{
  vi.useFakeTimers();
  const visibility=Object.assign(new EventTarget(),{hidden:true});
  const update=vi.fn();const stop=watchPublicCatalogClock(update,visibility);
  expect(update).toHaveBeenCalledTimes(1);expect(vi.getTimerCount()).toBe(0);
  visibility.hidden=false;visibility.dispatchEvent(new Event('visibilitychange'));
  expect(update).toHaveBeenCalledTimes(2);expect(vi.getTimerCount()).toBe(1);stop();
 });
});
