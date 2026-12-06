"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { LoanCard } from "@/components/loan-actions";
import { useMe } from "@/components/use-me";
import { Empty, ErrorNote, PageHeader } from "@/components/ui";

export function RequestsView() {
  const { me, isLoading, syncError } = useMe();
  const loans = useQuery(api.loans.listMine, me ? {} : "skip");
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <PageHeader
        kicker="Borrowing"
        title="My requests"
        description="Track what you asked for. You can mark an active loan returned once the item is back with its owner."
      />
      <div className="mt-8">
        {syncError ? <ErrorNote>{syncError}</ErrorNote> : null}
        {isLoading || !me || loans === undefined ? (
          <p className="text-muted">Loading your requests…</p>
        ) : loans.length === 0 ? (
          <Empty title="No requests yet." body="Find something on the catalog and ask to borrow it." />
        ) : (
          <ul className="space-y-4">
            {loans.map((loan) => (
              <li key={loan._id}>
                <LoanCard loan={loan} canDecide={false} canReturn />
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
