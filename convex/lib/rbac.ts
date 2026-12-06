import type { Role } from "./constants";

export type Actor = { id: string; role: Role };

export function isAdmin(actor: Actor): boolean {
  return actor.role === "admin";
}

export function canManageItem(actor: Actor, ownerId: string): boolean {
  return isAdmin(actor) || actor.id === ownerId;
}

export function canDecideLoan(actor: Actor, ownerId: string): boolean {
  return isAdmin(actor) || actor.id === ownerId;
}

export function canMarkReturned(
  actor: Actor,
  loan: { ownerId: string; borrowerId: string },
): boolean {
  return isAdmin(actor) || actor.id === loan.ownerId || actor.id === loan.borrowerId;
}

export function canViewLoan(
  actor: Actor,
  loan: { ownerId: string; borrowerId: string },
): boolean {
  return isAdmin(actor) || actor.id === loan.ownerId || actor.id === loan.borrowerId;
}

export function parseAdminEmails(raw: string | undefined): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((email) => email.trim().toLowerCase())
      .filter((email) => email.length > 0),
  );
}

export function isBootstrapAdmin(email: string | undefined, raw = process.env.ADMIN_EMAILS): boolean {
  if (!email) return false;
  return parseAdminEmails(raw).has(email.trim().toLowerCase());
}
