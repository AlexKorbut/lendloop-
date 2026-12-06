import { describe, expect, test } from "vitest";
import { NOTIFICATION_BACKOFF_MS } from "../convex/lib/retry";
import {
  canSystemTransition,
  canUserTransition,
  validateDueDate,
  validateItemDraft,
  validateNote,
  MAX_LOAN_MS,
  MIN_LOAN_MS,
} from "../convex/lib/lifecycle";
import {
  canDecideLoan,
  canManageItem,
  canMarkReturned,
  isBootstrapAdmin,
  parseAdminEmails,
} from "../convex/lib/rbac";
import { parseReminderKey, reminderKey, reminderTimestampInWindow, startOfUtcDay } from "../convex/lib/time";

const member = { id: "user_a", role: "member" as const };
const admin = { id: "user_admin", role: "admin" as const };

describe("rbac", () => {
  test("members manage only their own items and loans", () => {
    expect(canManageItem(member, "user_a")).toBe(true);
    expect(canManageItem(member, "user_b")).toBe(false);
    expect(canManageItem(admin, "user_b")).toBe(true);
    expect(canDecideLoan(member, "user_b")).toBe(false);
    expect(canDecideLoan(member, "user_a")).toBe(true);
    expect(canDecideLoan(admin, "user_b")).toBe(true);
    expect(canMarkReturned(member, { ownerId: "user_b", borrowerId: "user_a" })).toBe(true);
    expect(canMarkReturned(member, { ownerId: "user_b", borrowerId: "user_c" })).toBe(false);
    expect(canMarkReturned(admin, { ownerId: "user_b", borrowerId: "user_c" })).toBe(true);
  });

  test("bootstrap admin emails are a comma-separated allow list", () => {
    expect(parseAdminEmails(" Ada@Example.com, bob@example.com ,,")).toEqual(
      new Set(["ada@example.com", "bob@example.com"]),
    );
    expect(isBootstrapAdmin("Ada@Example.com", "ada@example.com")).toBe(true);
    expect(isBootstrapAdmin("nope@example.com", "ada@example.com")).toBe(false);
    expect(isBootstrapAdmin(undefined, "ada@example.com")).toBe(false);
  });
});

describe("loan lifecycle", () => {
  test("user transitions stop at terminal states and cannot mark overdue", () => {
    expect(canUserTransition("requested", "approved")).toBe(true);
    expect(canUserTransition("requested", "declined")).toBe(true);
    expect(canUserTransition("requested", "overdue")).toBe(false);
    expect(canUserTransition("approved", "returned")).toBe(true);
    expect(canUserTransition("approved", "overdue")).toBe(false);
    expect(canUserTransition("overdue", "returned")).toBe(true);
    expect(canUserTransition("declined", "approved")).toBe(false);
    expect(canUserTransition("returned", "approved")).toBe(false);
    expect(canSystemTransition("approved", "overdue")).toBe(true);
    expect(canSystemTransition("requested", "overdue")).toBe(false);
    expect(canSystemTransition("overdue", "overdue")).toBe(false);
  });

  test("due dates must be between one and ninety days out", () => {
    const now = Date.parse("2026-06-01T00:00:00.000Z");
    expect(validateDueDate(now + MIN_LOAN_MS, now).ok).toBe(true);
    expect(validateDueDate(now + MIN_LOAN_MS - 5 * 60 * 1000, now).ok).toBe(false);
    expect(validateDueDate(now + MAX_LOAN_MS, now).ok).toBe(true);
    expect(validateDueDate(now + MAX_LOAN_MS + 1000, now).ok).toBe(false);
  });

  test("item drafts and notes are trimmed and bounded", () => {
    expect(validateItemDraft({ name: "  Drill  ", category: "Tools", description: "  corded  " })).toEqual({
      ok: true,
      value: { name: "Drill", category: "Tools", description: "corded" },
    });
    expect(validateItemDraft({ name: "A", category: "Tools" }).ok).toBe(false);
    expect(validateItemDraft({ name: "Lamp", category: "Vehicles" }).ok).toBe(false);
    expect(validateNote("  bring it back clean  ")).toEqual({ ok: true, value: "bring it back clean" });
    const blank = validateNote("   ");
    expect(blank.ok && blank.value).toBeUndefined();
    expect(validateNote("x".repeat(281)).ok).toBe(false);
  });
});

describe("reminders", () => {
  test("idempotency keys are one per loan per UTC day", () => {
    const at = Date.parse("2026-03-15T23:30:00.000Z");
    expect(startOfUtcDay(at)).toBe(Date.parse("2026-03-15T00:00:00.000Z"));
    expect(reminderKey("loan1", at)).toBe("remind:loan1:2026-03-15");
    expect(parseReminderKey("remind:loan1:2026-03-15")).toEqual({ loanId: "loan1", day: "2026-03-15" });
    expect(parseReminderKey("nope")).toBeNull();
    expect(reminderTimestampInWindow(at, at + 60_000)).toBe(true);
    expect(reminderTimestampInWindow(at, at + 48 * 60 * 60 * 1000)).toBe(false);
  });

  test("notification retries use exponential backoff", () => {
    const delays = NOTIFICATION_BACKOFF_MS.filter((delay) => delay > 0);
    expect(delays.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < delays.length; i++) {
      expect(delays[i]).toBeGreaterThanOrEqual((delays[i - 1] ?? 0) * 2);
    }
  });
});
