"use client";

import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { messageFrom } from "@/lib/errors";
import { useMe } from "@/components/use-me";
import type { OwnedItem } from "@/components/types";
import { Button, CategorySelect, Empty, ErrorNote, PageHeader, StatusPill, fieldClass } from "@/components/ui";

export function ListingsView() {
  const { me, isLoading, syncError } = useMe();
  const items = useQuery(api.items.listMine, me ? {} : "skip");
  if (syncError) return <Shell><ErrorNote>{syncError}</ErrorNote></Shell>;
  if (isLoading || !me || items === undefined) return <Shell><p className="text-muted">Loading your listings…</p></Shell>;

  return (
    <Shell>
      <PageHeader
        kicker="Your shelf"
        title="My listings"
        description="People browsing the catalog see the name and category. The description is only visible after someone signs in."
      />
      <CreateForm />
      <div className="mt-8">
        {items.length === 0 ? (
          <Empty title="You have not listed anything yet." body="Add an item above. You can remove it once any loan is closed." />
        ) : (
          <ul className="space-y-4">
            {items.map((item) => (
              <ItemRow key={item._id} item={item} />
            ))}
          </ul>
        )}
      </div>
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>;
}

function CreateForm() {
  const create = useMutation(api.items.create);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<string>("Tools");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await create({ name, category, description });
      setName("");
      setDescription("");
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-8 grid gap-3 rounded-2xl border border-line bg-card p-5 md:grid-cols-2">
      <label className="block text-sm md:col-span-2">
        <span className="text-muted">Name</span>
        <input value={name} onChange={(event) => setName(event.target.value)} required className={`${fieldClass} mt-1`} />
      </label>
      <label className="block text-sm">
        <span className="text-muted">Category</span>
        <CategorySelect value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1" />
      </label>
      <label className="block text-sm md:col-span-2">
        <span className="text-muted">Description</span>
        <textarea value={description} onChange={(event) => setDescription(event.target.value)} className={`${fieldClass} mt-1 min-h-24`} />
      </label>
      <div className="md:col-span-2 flex items-center gap-3">
        <Button type="submit" disabled={pending}>{pending ? "Listing…" : "List item"}</Button>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </form>
  );
}

function ItemRow({ item }: { item: OwnedItem }) {
  const update = useMutation(api.items.update);
  const remove = useMutation(api.items.remove);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(item.name);
  const [category, setCategory] = useState<string>(item.category);
  const [description, setDescription] = useState(item.description);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await update({ itemId: item._id, name, category, description });
      setEditing(false);
    } catch (caught) {
      setError(messageFrom(caught));
    } finally {
      setPending(false);
    }
  }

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
    <li className="rounded-2xl border border-line bg-card p-5">
      {editing ? (
        <form onSubmit={(event) => void save(event)} className="grid gap-3">
          <input value={name} onChange={(event) => setName(event.target.value)} className={fieldClass} />
          <CategorySelect value={category} onChange={(event) => setCategory(event.target.value)} />
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} className={`${fieldClass} min-h-24`} />
          <ErrorNote>{error}</ErrorNote>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>Save</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">{item.category}</p>
            <h2 className="mt-1 font-serif text-2xl">{item.name}</h2>
            {item.description ? <p className="mt-2 max-w-2xl text-sm text-muted">{item.description}</p> : null}
          </div>
          <StatusPill status={item.status} />
        </div>
      )}
      {!editing ? (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="ghost" onClick={() => setEditing(true)}>Edit</Button>
          {confirming ? (
            <Button variant="danger" disabled={pending} onClick={() => void destroy()}>
              {pending ? "Removing…" : "Confirm remove"}
            </Button>
          ) : (
            <Button variant="ghost" onClick={() => setConfirming(true)}>Remove</Button>
          )}
          <ErrorNote>{error}</ErrorNote>
        </div>
      ) : null}
    </li>
  );
}
