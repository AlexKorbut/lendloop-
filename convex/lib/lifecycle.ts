import {
  type Category,
  type LoanStatus,
  isCategory,
} from "./constants";

export const MIN_LOAN_MS = 24 * 60 * 60 * 1000;
export const MAX_LOAN_MS = 90 * 24 * 60 * 60 * 1000;
const DUE_SLACK_MS = 60 * 1000;

const USER_TRANSITIONS: Record<LoanStatus, readonly LoanStatus[]> = {
  requested: ["approved", "declined"],
  approved: ["returned"],
  overdue: ["returned"],
  declined: [],
  returned: [],
};

/** System-only. Members cannot push a loan into overdue themselves. */
const SYSTEM_TRANSITIONS: Record<LoanStatus, readonly LoanStatus[]> = {
  requested: [],
  approved: ["overdue"],
  overdue: [],
  declined: [],
  returned: [],
};

export type Check = { ok: true } | { ok: false; message: string };

export type ItemDraft =
  | { ok: true; value: { name: string; category: Category; description: string } }
  | { ok: false; message: string };

export type NoteResult = { ok: true; value?: string } | { ok: false; message: string };

export function canUserTransition(from: LoanStatus, to: LoanStatus): boolean {
  return USER_TRANSITIONS[from].includes(to);
}

export function canSystemTransition(from: LoanStatus, to: LoanStatus): boolean {
  return SYSTEM_TRANSITIONS[from].includes(to);
}

export function validateDueDate(dueDate: number, now = Date.now()): Check {
  if (!Number.isFinite(dueDate)) {
    return { ok: false, message: "Due date is invalid." };
  }
  if (dueDate < now + MIN_LOAN_MS - DUE_SLACK_MS) {
    return { ok: false, message: "Due date must be at least one day from now." };
  }
  if (dueDate > now + MAX_LOAN_MS) {
    return { ok: false, message: "Due date cannot be more than 90 days out." };
  }
  return { ok: true };
}

export function validateItemDraft(input: {
  name: string;
  category: string;
  description?: string;
}): ItemDraft {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) {
    return { ok: false, message: "Name must be 2–80 characters." };
  }
  if (!isCategory(input.category)) {
    return { ok: false, message: "Pick a category from the list." };
  }
  const description = (input.description ?? "").trim();
  if (description.length > 500) {
    return { ok: false, message: "Description must be 500 characters or fewer." };
  }
  return { ok: true, value: { name, category: input.category, description } };
}

export function validateNote(note: string | undefined): NoteResult {
  if (note === undefined || note.trim() === "") return { ok: true, value: undefined };
  const value = note.trim();
  if (value.length > 280) {
    return { ok: false, message: "Note must be 280 characters or fewer." };
  }
  return { ok: true, value };
}
