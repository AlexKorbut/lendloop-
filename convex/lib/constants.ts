export const CATEGORIES = [
  "Books",
  "Tools",
  "Kitchen",
  "Outdoor",
  "Electronics",
  "Kids",
  "Sports",
  "Other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const LOAN_STATUSES = [
  "requested",
  "approved",
  "declined",
  "returned",
  "overdue",
] as const;

export type LoanStatus = (typeof LOAN_STATUSES)[number];

export const ITEM_STATUSES = ["available", "on_loan", "removed"] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const ROLES = ["admin", "member"] as const;

export type Role = (typeof ROLES)[number];

export const OPEN_LOAN_STATUSES: readonly LoanStatus[] = [
  "requested",
  "approved",
  "overdue",
];

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function isLoanStatus(value: string): value is LoanStatus {
  return (LOAN_STATUSES as readonly string[]).includes(value);
}

export function isRole(value: string): value is Role {
  return value === "admin" || value === "member";
}
