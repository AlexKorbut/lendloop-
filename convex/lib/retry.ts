/** Delays before each outbound attempt. The first try is immediate; then exponential. */
export const NOTIFICATION_BACKOFF_MS = [0, 400, 1200] as const;

export function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}
