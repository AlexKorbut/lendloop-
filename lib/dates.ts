import { MAX_LOAN_MS, MIN_LOAN_MS } from "@/convex/lib/lifecycle";

export function utcDay(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

export function endOfUtcDay(day: string) {
  return Date.parse(`${day}T23:59:59.999Z`);
}

export function earliestDueDay(now = Date.now()) {
  return utcDay(now + MIN_LOAN_MS);
}

export function latestDueDay(now = Date.now()) {
  const target = now + MAX_LOAN_MS;
  const day = utcDay(target);
  return endOfUtcDay(day) > target ? utcDay(target - 24 * 60 * 60 * 1000) : day;
}

export function defaultDueDay(now = Date.now()) {
  const preferred = utcDay(now + 14 * 24 * 60 * 60 * 1000);
  const earliest = earliestDueDay(now);
  const latest = latestDueDay(now);
  if (preferred < earliest) return earliest;
  if (preferred > latest) return latest;
  return preferred;
}

export function formatWhen(ms: number) {
  return `${new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(ms)} UTC`;
}

export function formatDay(ms: number) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(ms);
}
