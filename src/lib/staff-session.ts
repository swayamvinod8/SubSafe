export const staffCheckTimeoutMs = 5_000;
export const staffCheckError = 'Staff access could not be verified. Please sign in again.';

export async function withStaffDeadline<T>(check: () => Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve().then(check),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(staffCheckError)), staffCheckTimeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}