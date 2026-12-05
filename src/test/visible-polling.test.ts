import { afterEach, describe, expect, it, vi } from 'vitest';
import { startVisiblePolling } from '../lib/visible-polling';

function screen() {
  const events = new EventTarget();
  return Object.assign(events, { hidden: false });
}
afterEach(() => { vi.useRealTimers(); });
describe('UI polling without wasting background reads', () => {
  it('keeps the existing four-second cadence while visible', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockResolvedValue(null);
    const stop = startVisiblePolling(load, 4000, screen());
    await vi.advanceTimersByTimeAsync(12000);
    expect(load).toHaveBeenCalledTimes(4);
    stop();
  });
  it('does not read while hidden and reads immediately on return', async () => {
    vi.useFakeTimers();
    const visibility = screen();
    const load = vi.fn().mockResolvedValue(null);
    const stop = startVisiblePolling(load, 4000, visibility);
    await vi.advanceTimersByTimeAsync(0);
    visibility.hidden = true;
    await vi.advanceTimersByTimeAsync(12000);
    expect(load).toHaveBeenCalledTimes(1);
    visibility.hidden = false;
    visibility.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(0);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
  });
  it('never overlaps slow reads and removes timers and listeners on exit', async () => {
    vi.useFakeTimers();
    const visibility = screen();
    let finish: (() => void) | undefined;
    const load = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    const stop = startVisiblePolling(load, 4000, visibility);
    await vi.advanceTimersByTimeAsync(12000);
    visibility.dispatchEvent(new Event('visibilitychange'));
    expect(load).toHaveBeenCalledTimes(1);
    finish?.();
    await vi.advanceTimersByTimeAsync(4000);
    expect(load).toHaveBeenCalledTimes(2);
    stop();
    finish?.();
    visibility.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(12000);
    expect(load).toHaveBeenCalledTimes(2);
  });
});