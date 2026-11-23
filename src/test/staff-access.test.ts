import { describe, expect, it, vi } from 'vitest';
import { hasStaffAccess, requireStaffAccess } from '@/lib/staff-access';

type StaffClient = Parameters<typeof hasStaffAccess>[0];
function client(data: unknown, error: unknown = null) {
  const rpc = vi.fn().mockResolvedValue({ data, error });
  return { value: { rpc } as unknown as StaffClient, rpc };
}

describe('Approved staff access', () => {
  it('permits explicitly approved staff', async () => {
    const approved = client(true);
    await expect(requireStaffAccess(approved.value)).resolves.toBeUndefined();
    expect(approved.rpc).toHaveBeenCalledWith('has_staff_access');
  });
  it('rejects signed-in accounts without a staff role', async () => {
    await expect(requireStaffAccess(client(false).value)).rejects.toThrow('Approved staff access required.');
  });
  it('denies access when role verification fails', async () => {
    expect(await hasStaffAccess(client(true, { message: 'Unavailable' }).value)).toBe(false);
  });
  it('does not grant access for a missing role result', async () => {
    expect(await hasStaffAccess(client(null).value)).toBe(false);
  });
});