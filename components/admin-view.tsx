"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LoanCard } from "@/components/loan-actions";
import type { AdminItem, MemberRow } from "@/components/types";
import { useMe } from "@/components/use-me";
import { Button, Empty, ErrorNote, PageHeader, StatusPill } from "@/components/ui";
import { messageFrom } from "@/lib/errors";

export function AdminView() {
  const { me, isLoading, syncError } = useMe();
  const allowed = me?.role === "admin";
  const users = useQuery(api.users.list, allowed ? {} : "skip");
  const items = useQuery(api.items.listAll, allowed ? {} : "skip");
  const loans = useQuery(api.loans.listAll, allowed ? {} : "skip");

  return (
    <main className="mx-auto max-w-6xl space-y-12 px-6 py-10">
      <PageHeader
        kicker="Staff"
        title="Admin"
        description="Role changes and every listing or loan. The same checks run in Convex, not only on this page."
      />
      {syncError ? <ErrorNote>{syncError}</ErrorNote> : null}
      {isLoading || !me ? (
        <p className="text-muted">Loading…</p>
      ) : !allowed ? (
        <Empty title="Admins only." body="Your account is a member. An admin can promote you, or you can be listed in ADMIN_EMAILS." />
      ) : (
        <>
          <section>
            <h2 className="font-serif text-2xl">Members</h2>
            <ul className="mt-4 divide-y divide-line rounded-2xl border border-line bg-card">
              {(users ?? []).map((user) => (
                <MemberRowView key={user._id} user={user} self={user._id === me._id} />
              ))}
            </ul>
          </section>
          <section>
            <h2 className="font-serif text-2xl">Items</h2>
            {items && items.length === 0 ? (
              <div className="mt-4">
                <Empty title="No items." body="Members have not listed anything." />
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {(items ?? []).map((item) => (
                  <AdminItemRow key={item._id} item={item} />
                ))}
              </ul>
            )}
          </section>
          <section>
            <h2 className="font-serif text-2xl">Loans</h2>
            <ul className="mt-4 space-y-4">
              {(loans ?? []).map((loan) => (
                <li key={loan._id}>
                  <LoanCard loan={loan} canDecide canReturn />
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </main>
  );
}

function MemberRowView({ user, self }: { user: MemberRow; self: boolean }) {
  const setRole = useMutation(api.users.setRole);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function change(role: "admin" | "member") {
    setPending(true);
    setError(null);
    try {
      await setRole({ userId: user._id, role });
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <div>
        <p className="font-semibold text-ink">
          {user.name}
          {self ? " (you)" : ""}
        </p>
        <p className="text-sm text-muted">{user.email || "No email on the token"}</p>
        <ErrorNote>{error}</ErrorNote>
      </div>
      <div className="flex items-center gap-2">
        <StatusPill status={user.role} />
        {user.role === "admin" ? (
          <Button variant="ghost" disabled={pending} onClick={() => void change("member")}>
            Make member
          </Button>
        ) : (
          <Button variant="ghost" disabled={pending} onClick={() => void change("admin")}>
            Make admin
          </Button>
        )}
      </div>
    </li>
  );
}

function AdminItemRow({ item }: { item: AdminItem }) {
  const remove = useMutation(api.items.remove);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function destroy() {
    setPending(true);
    setError(null);
    try {
      await remove({ itemId: item._id as Id<"items"> });
    } catch (caught) {
      setError(messageFrom(caught));
      setPending(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-5 py-4">
      <div>
        <p className="font-semibold text-ink">{item.name}</p>
        <p className="text-sm text-muted">
          {item.category} · {item.ownerName} · {item.ownerEmail}
        </p>
        <ErrorNote>{error}</ErrorNote>
      </div>
      <div className="flex items-center gap-2">
        <StatusPill status={item.status} />
        <Button variant="ghost" disabled={pending} onClick={() => void destroy()}>
          Remove
        </Button>
      </div>
    </li>
  );
}
