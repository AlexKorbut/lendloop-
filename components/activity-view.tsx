"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useMe } from "@/components/use-me";
import { Empty, ErrorNote, PageHeader } from "@/components/ui";
import { formatWhen } from "@/lib/dates";

export function ActivityView() {
  const { me, isLoading, syncError } = useMe();
  const rows = useQuery(api.activity.list, me ? {} : "skip");
  return (
    <main className="mx-auto max-w-6xl px-6 py-10">
      <PageHeader
        kicker="Audit"
        title="Activity"
        description={
          me?.role === "admin"
            ? "Admins see every event. Members only see events they took part in."
            : "Loans, listings, and notifications you are part of."
        }
      />
      <div className="mt-8">
        {syncError ? <ErrorNote>{syncError}</ErrorNote> : null}
        {isLoading || !me || rows === undefined ? (
          <p className="text-muted">Loading activity…</p>
        ) : rows.length === 0 ? (
          <Empty title="No activity yet." body="List an item or request one to start the log." />
        ) : (
          <ol className="space-y-3">
            {rows.map((row) => (
              <li key={row._id} className="grid gap-1 rounded-2xl border border-line bg-card px-5 py-4 sm:grid-cols-[11rem_1fr]">
                <time className="text-sm text-muted">{formatWhen(row.createdAt)}</time>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">{row.kind}</p>
                  <p className="mt-1 text-ink">{row.summary}</p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </div>
    </main>
  );
}
