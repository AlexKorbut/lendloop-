export function startOfUtcDay(ms: number): number {
  const date = new Date(ms);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function utcDateKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/** One reminder per loan per UTC day. Retries of the same day reuse this key. */
export function reminderKey(loanId: string, at: number): string {
  return `remind:${loanId}:${utcDateKey(at)}`;
}

export function parseReminderKey(key: string): { loanId: string; day: string } | null {
  const match = /^remind:([^:]+):(\d{4}-\d{2}-\d{2})$/.exec(key);
  if (!match) return null;
  const loanId = match[1];
  const day = match[2];
  if (!loanId || !day) return null;
  return { loanId, day };
}

const REMINDER_WINDOW_MS = 24 * 60 * 60 * 1000;

export function reminderTimestampInWindow(sentAt: number, now = Date.now()): boolean {
  return Number.isFinite(sentAt) && sentAt <= now + 5 * 60 * 1000 && now - sentAt <= REMINDER_WINDOW_MS;
}
