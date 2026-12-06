"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useMemo, useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES } from "@/convex/lib/constants";
import { defaultDueDay, earliestDueDay, endOfUtcDay, latestDueDay } from "@/lib/dates";
import { messageFrom } from "@/lib/errors";
import { Button, Empty, ErrorNote, fieldClass } from "@/components/ui";
import type { BrowsableItem, PublicItem } from "@/components/types";

export function Catalog() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const filters = useMemo(
    () => ({
      category: category || undefined,
      search: search.trim() || undefined,
    }),
    [category, search],
  );
  const ready = isAuthenticated && !!me;
  const publicItems = useQuery(api.items.listPublic, ready ? "skip" : filters);
  const memberItems = useQuery(api.items.listBrowsable, ready ? filters : "skip");
  const loading = isLoading || (ready ? memberItems === undefined : publicItems === undefined);

  return (
    <section className="mx-auto max-w-6xl px-6 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search by name"
          className={`${fieldClass} max-w-xs`}
          aria-label="Search by name"
        />
        <div className="flex flex-wrap gap-2">
          <FilterChip active={category === ""} onClick={() => setCategory("")}>
            All
          </FilterChip>
          {CATEGORIES.map((item) => (
            <FilterChip key={item} active={category === item} onClick={() => setCategory(item)}>
              {item}
            </FilterChip>
          ))}
        </div>
      </div>
      <div className="mt-8">
        {loading ? (
          <p className="text-muted">Loading the shelf…</p>
        ) : ready && memberItems ? (
          memberItems.length === 0 ? (
            <Empty title="Nothing in this view." body="Try another category, or list something you can lend." />
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {memberItems.map((item) => (
                <MemberCard key={item._id} item={item} />
              ))}
            </ul>
          )
        ) : publicItems && publicItems.length === 0 ? (
          <Empty title="The shelf is empty." body="Sign in to list the first item." />
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(publicItems ?? []).map((item) => (
              <PublicCard key={item._id} item={item} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-sm ${active ? "bg-pine text-paper" : "bg-card text-muted ring-1 ring-line hover:text-ink"}`}
    >
      {children}
    </button>
  );
}

function PublicCard({ item }: { item: PublicItem }) {
  return (
    <li className="rounded-2xl border border-line bg-card p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">{item.category}</p>
      <h2 className="mt-2 font-serif text-2xl text-ink">{item.name}</h2>
    </li>
  );
}

function MemberCard({ item }: { item: BrowsableItem }) {
  const request = useMutation(api.loans.request);
  const [open, setOpen] = useState(false);
  const [due, setDue] = useState(defaultDueDay);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    setPending(true);
    setError(null);
    try {
      await request({
        itemId: item._id as Id<"items">,
        proposedDueDate: endOfUtcDay(due),
        note: note.trim() || undefined,
      });
      setOpen(false);
      setNote("");
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <li className="flex flex-col rounded-2xl border border-line bg-card p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">{item.category}</p>
      <h2 className="mt-2 font-serif text-2xl text-ink">{item.name}</h2>
      {item.description ? <p className="mt-2 text-sm text-muted">{item.description}</p> : null}
      <p className="mt-4 text-sm text-muted">
        {item.availability === "available"
          ? "Available"
          : item.availability === "pending"
            ? "Request pending"
            : "Currently on loan"}
      </p>
      {item.canRequest ? (
        <div className="mt-4">
          {open ? (
            <div className="space-y-3">
              <label className="block text-sm">
                <span className="text-muted">Due date (UTC)</span>
                <input
                  type="date"
                  value={due}
                  min={earliestDueDay()}
                  max={latestDueDay()}
                  onChange={(event) => setDue(event.target.value)}
                  className={`${fieldClass} mt-1`}
                />
              </label>
              <textarea
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Note for the owner (optional)"
                maxLength={280}
                className={`${fieldClass} min-h-20`}
              />
              <ErrorNote>{error}</ErrorNote>
              <div className="flex gap-2">
                <Button disabled={pending} onClick={() => void submit()}>
                  {pending ? "Sending…" : "Send request"}
                </Button>
                <Button variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button onClick={() => setOpen(true)}>Request to borrow</Button>
          )}
        </div>
      ) : null}
    </li>
  );
}
