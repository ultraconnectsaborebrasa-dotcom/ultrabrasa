import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startAdaptivePolling } from './adaptive-polling';

describe('adaptive read polling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('uses 30s when healthy and the shorter interval after a reconnect event', async () => {
    let healthy=true;
    const load=vi.fn(async()=>true);
    const poll=startAdaptivePolling(load,()=>healthy?30000:3000);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(29999);
    expect(load).toHaveBeenCalledTimes(1);
    healthy=false;poll.wake();
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(3);
    poll.stop();
  });

  it('backs off failures and resets the delay after success', async () => {
    const load=vi.fn<()=>Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
    const poll=startAdaptivePolling(load,()=>4000,{retryMs:1000,maxRetryMs:8000});
    await vi.advanceTimersByTimeAsync(999);expect(load).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1999);expect(load).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);expect(load).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(4000);expect(load).toHaveBeenCalledTimes(4);
    poll.stop();
  });

  it('does not send reads while offline and resumes immediately', async () => {
    let online=false;
    const load=vi.fn(async()=>true);
    const poll=startAdaptivePolling(load,()=>3000,{online:()=>online});
    await vi.advanceTimersByTimeAsync(60000);expect(load).not.toHaveBeenCalled();
    online=true;poll.wake();await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(1);
    poll.stop();await vi.advanceTimersByTimeAsync(60000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('coalesces wake events during slow reads and never overlaps requests', async () => {
    let done:(ok:boolean)=>void=()=>{};
    const load=vi.fn(()=>new Promise<boolean>(resolve=>{done=resolve;}));
    const poll=startAdaptivePolling(load,()=>3000);
    poll.wake();poll.wake();await vi.advanceTimersByTimeAsync(10000);
    expect(load).toHaveBeenCalledTimes(1);
    done(true);await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    poll.stop();done(true);await vi.advanceTimersByTimeAsync(60000);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
