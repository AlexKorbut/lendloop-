"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { LoanCard } from "@/components/loan-actions";
import { useMe } from "@/components/use-me";
import { Empty, ErrorNote, PageHeader } from "@/components/ui";

export function IncomingView() {
  const { me, isLoading, syncError } = useMe();
  const loans = useQuery(api.loans.listIncoming, me ? {} : "skip");
  const open = loans?.filter((loan) => loan.status === "requested" || loan.status === "approved" || loan.status === "overdue");
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <PageHeader
        kicker="Lending"
        title="Incoming requests"
        description="Approve or decline requests for your items, and mark a loan returned when you have the item back."
      />
      <div className="mt-8 space-y-8">
        {syncError ? <ErrorNote>{syncError}</ErrorNote> : null}
        {isLoading || !me || loans === undefined || open === undefined ? (
          <p className="text-muted">Loading incoming requests…</p>
        ) : open.length === 0 ? (
          <Empty title="No open requests." body="When someone asks to borrow one of your items, it will land here." />
        ) : (
          <ul className="space-y-4">
            {open.map((loan) => (
              <li key={loan._id}>
                <LoanCard loan={loan} canDecide canReturn />
              </li>
            ))}
          </ul>
        )}
        {loans && loans.some((loan) => loan.status === "declined" || loan.status === "returned") ? (
          <section>
            <h2 className="font-serif text-2xl">History</h2>
            <ul className="mt-4 space-y-4">
              {loans
                .filter((loan) => loan.status === "declined" || loan.status === "returned")
                .map((loan) => (
                  <li key={loan._id}>
                    <LoanCard loan={loan} canDecide={false} canReturn={false} />
                  </li>
                ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}
