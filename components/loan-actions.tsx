"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { defaultDueDay, earliestDueDay, endOfUtcDay, formatDay, latestDueDay, utcDay } from "@/lib/dates";
import { messageFrom } from "@/lib/errors";
import { Button, ErrorNote, StatusPill, fieldClass } from "@/components/ui";

type LoanActionItem = {
  _id: Id<"loans">;
  status: "requested" | "approved" | "declined" | "returned" | "overdue";
  itemName: string;
  itemCategory: string;
  proposedDueDate: number;
  dueDate?: number;
  note?: string;
  requestedAt: number;
  borrowerName?: string;
  borrowerEmail?: string;
  ownerName?: string;
};

export function LoanCard({
  loan,
  canDecide,
  canReturn,
}: {
  loan: LoanActionItem;
  canDecide: boolean;
  canReturn: boolean;
}) {
  return (
    <article className="rounded-2xl border border-line bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">{loan.itemCategory}</p>
          <h2 className="mt-1 font-serif text-2xl text-ink">{loan.itemName}</h2>
        </div>
        <StatusPill status={loan.status} />
      </div>
      <dl className="mt-4 grid gap-2 text-sm text-muted sm:grid-cols-2">
        {loan.borrowerName ? (
          <div>
            <dt className="text-xs uppercase tracking-wide">Borrower</dt>
            <dd className="text-ink">
              {loan.borrowerName}
              {loan.borrowerEmail ? ` · ${loan.borrowerEmail}` : ""}
            </dd>
          </div>
        ) : null}
        {loan.ownerName ? (
          <div>
            <dt className="text-xs uppercase tracking-wide">Owner</dt>
            <dd className="text-ink">{loan.ownerName}</dd>
          </div>
        ) : null}
        <div>
          <dt className="text-xs uppercase tracking-wide">Proposed due</dt>
          <dd className="text-ink">{formatDay(loan.proposedDueDate)}</dd>
        </div>
        {loan.dueDate ? (
          <div>
            <dt className="text-xs uppercase tracking-wide">Due</dt>
            <dd className="text-ink">{formatDay(loan.dueDate)}</dd>
          </div>
        ) : null}
      </dl>
      {loan.note ? <p className="mt-3 text-sm text-ink">{loan.note}</p> : null}
      {loan.status === "approved" ? (
        <p className="mt-3 text-sm text-muted">
          If this date passes, the daily reminder job marks the loan overdue and emails the owner.
        </p>
      ) : null}
      {canDecide && loan.status === "requested" ? <Decide loan={loan} /> : null}
      {canReturn && (loan.status === "approved" || loan.status === "overdue") ? <Return loanId={loan._id} /> : null}
    </article>
  );
}

function Decide({ loan }: { loan: LoanActionItem }) {
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const [due, setDue] = useState(utcDay(loan.proposedDueDate));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"approve" | "decline" | null>(null);
  const safeDue = due < earliestDueDay() ? defaultDueDay() : due;

  async function run(kind: "approve" | "decline") {
    setPending(kind);
    setError(null);
    try {
      if (kind === "approve") {
        await approve({ loanId: loan._id, dueDate: endOfUtcDay(safeDue) });
      } else {
        await decline({ loanId: loan._id });
      }
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <label className="block text-sm">
        <span className="text-muted">Due date if approved (UTC)</span>
        <input
          type="date"
          value={safeDue}
          min={earliestDueDay()}
          max={latestDueDay()}
          onChange={(event) => setDue(event.target.value)}
          className={`${fieldClass} mt-1 max-w-xs`}
        />
      </label>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <Button disabled={pending !== null} onClick={() => void run("approve")}>
          {pending === "approve" ? "Approving…" : "Approve"}
        </Button>
        <Button variant="ghost" disabled={pending !== null} onClick={() => void run("decline")}>
          {pending === "decline" ? "Declining…" : "Decline"}
        </Button>
      </div>
    </div>
  );
}

function Return({ loanId }: { loanId: Id<"loans"> }) {
  const markReturned = useMutation(api.loans.markReturned);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function run() {
    setPending(true);
    setError(null);
    try {
      await markReturned({ loanId });
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 border-t border-line pt-4">
      <ErrorNote>{error}</ErrorNote>
      {confirming ? (
        <div className="flex gap-2">
          <Button disabled={pending} onClick={() => void run()}>
            {pending ? "Saving…" : "Confirm return"}
          </Button>
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button variant="ghost" onClick={() => setConfirming(true)}>
          Mark returned
        </Button>
      )}
    </div>
  );
}
