import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { CATEGORIES, type LoanStatus } from "@/convex/lib/constants";

export const fieldClass =
  "w-full rounded-xl border border-line bg-card px-3 py-2 text-sm text-ink outline-none focus:border-pine";

export function PageHeader({
  kicker,
  title,
  description,
  action,
}: {
  kicker: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">{kicker}</p>
        <h1 className="mt-1 font-serif text-4xl tracking-tight text-ink">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-muted">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Button({
  variant = "primary",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "ghost" | "danger";
}) {
  const styles = {
    primary: "bg-pine text-paper hover:bg-pine-dark",
    ghost: "border border-line bg-card text-ink hover:bg-paper-2",
    danger: "bg-clay text-white hover:opacity-90",
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center rounded-full px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...props}
    />
  );
}

export function CategorySelect(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...props} className={`${fieldClass} ${props.className ?? ""}`}>
      {CATEGORIES.map((category) => (
        <option key={category} value={category}>
          {category}
        </option>
      ))}
    </select>
  );
}

const STATUS_STYLES: Record<string, string> = {
  requested: "bg-amber-soft text-amber",
  approved: "bg-pine-soft text-pine-dark",
  declined: "bg-paper-2 text-muted",
  returned: "bg-paper-2 text-ink",
  overdue: "bg-clay-soft text-clay",
  available: "bg-pine-soft text-pine-dark",
  on_loan: "bg-amber-soft text-amber",
  pending: "bg-amber-soft text-amber",
};

const STATUS_LABELS: Record<string, string> = {
  requested: "Requested",
  approved: "Approved",
  declined: "Declined",
  returned: "Returned",
  overdue: "Overdue",
  available: "Available",
  on_loan: "On loan",
  pending: "Pending",
  admin: "Admin",
  member: "Member",
};

export function StatusPill({ status }: { status: LoanStatus | string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold uppercase tracking-wide ${STATUS_STYLES[status] ?? "bg-paper-2 text-ink"}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

export function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-card px-6 py-12 text-center">
      <p className="font-serif text-2xl text-ink">{title}</p>
      <p className="mt-2 text-muted">{body}</p>
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <p className="text-sm text-clay">{children}</p>;
}
