import { describe, expect, it, vi } from 'vitest';
import { friendlyError, memberRole, requireRole } from '@/lib/staff-access';

type Client = Parameters<typeof memberRole>[0];
function client(data: unknown, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { value: { rpc } as unknown as Client, rpc };
}
const rid = '00000000-0000-4000-8000-0000000000aa';
describe('Restaurant roles', () => {
  it('asks the database for the role in this restaurant', async () => {
    const c = client('manager');
    expect(await memberRole(c.value, rid)).toBe('manager');
    expect(c.rpc).toHaveBeenCalledWith('member_role', { p_restaurant_id: rid });
  });
  it('treats errors and missing roles as no access', async () => {
    expect(await memberRole(client('owner', { message: 'down' }).value, rid)).toBeNull();
    await expect(requireRole(client(null).value, rid)).rejects.toThrow('You do not have access');
  });
  it('limits manager-only actions to owners and managers', async () => {
    await expect(requireRole(client('staff').value, rid, ['owner', 'manager'])).rejects.toThrow();
    await expect(requireRole(client('owner').value, rid, ['owner', 'manager'])).resolves.toBe('owner');
  });
  it('shows only messages the database wrote for people', () => {
    expect(friendlyError({ code: 'P0001', message: 'End the existing active swap first' }, 'fallback')).toBe('End the existing active swap first');
    expect(friendlyError({ code: '23505', message: 'duplicate key value violates…' }, 'fallback')).toBe('fallback');
    expect(friendlyError(null, 'fallback')).toBe('fallback');
  });
});
