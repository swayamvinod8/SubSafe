import { afterEach, describe, expect, it, vi } from 'vitest';
import { staffCheckTimeoutMs, withStaffDeadline } from '@/lib/staff-session';

afterEach(() => vi.useRealTimers());
describe('Staff access deadline', () => {
  it('rejects a hanging staff check at exactly five seconds', async () => {
    vi.useFakeTimers();
    expect(staffCheckTimeoutMs).toBe(5000);
    const check = withStaffDeadline(() => new Promise(() => {}));
    const result = expect(check).rejects.toThrow('Staff access could not be verified');
    await vi.advanceTimersByTimeAsync(5000);
    await result;
    expect(vi.getTimerCount()).toBe(0);
  });
  it('returns a validated result and clears its deadline', async () => {
    vi.useFakeTimers();
    await expect(withStaffDeadline(async () => 'approved')).resolves.toBe('approved');
    expect(vi.getTimerCount()).toBe(0);
  });
  it('rejects failed checks instead of leaving access pending', async () => {
    await expect(withStaffDeadline(async () => { throw new Error('offline'); })).rejects.toThrow('offline');
  });
});