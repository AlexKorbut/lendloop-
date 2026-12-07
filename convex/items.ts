import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mutation, query } from "./_generated/server";
import { record } from "./lib/activity";
import { requireAdmin, requireUser } from "./lib/auth";
import { OPEN_LOAN_STATUSES } from "./lib/constants";
import { fail } from "./lib/errors";
import { validateItemDraft } from "./lib/lifecycle";
import { canManageItem } from "./lib/rbac";

const searchArgs = {
  category: v.optional(v.string()),
  search: v.optional(v.string()),
};

function matchesFilters(
  item: { name: string; category: string },
  filters: { category?: string; search?: string },
) {
  if (filters.category && item.category !== filters.category) return false;
  const search = filters.search?.trim().slice(0, 80).toLowerCase();
  if (search && !item.name.toLowerCase().includes(search)) return false;
  return true;
}

async function listedItems(ctx: QueryCtx) {
  const [available, onLoan] = await Promise.all([
    ctx.db.query("items").withIndex("by_status", (q) => q.eq("status", "available")).collect(),
    ctx.db.query("items").withIndex("by_status", (q) => q.eq("status", "on_loan")).collect(),
  ]);
  return [...available, ...onLoan].sort((a, b) => b.createdAt - a.createdAt);
}

async function openLoansByItem(ctx: QueryCtx | MutationCtx) {
  const loans = await ctx.db.query("loans").collect();
  const open = new Map<Id<"items">, Doc<"loans">["status"]>();
  for (const loan of loans) {
    if ((OPEN_LOAN_STATUSES as readonly string[]).includes(loan.status)) {
      open.set(loan.itemId, loan.status);
    }
  }
  return open;
}

export const listPublic = query({
  args: searchArgs,
  handler: async (ctx, args) => {
    const items = await listedItems(ctx);
    return items
      .filter((item) => matchesFilters(item, args))
      .map((item) => ({
        _id: item._id,
        name: item.name,
        category: item.category,
      }));
  },
});

export const listBrowsable = query({
  args: searchArgs,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const [items, open] = await Promise.all([listedItems(ctx), openLoansByItem(ctx)]);
    return items
      .filter((item) => matchesFilters(item, args))
      .map((item) => {
        const loanStatus = open.get(item._id);
        const availability =
          item.status === "on_loan" ? "on_loan" : loanStatus === "requested" ? "pending" : "available";
        return {
          _id: item._id,
          name: item.name,
          category: item.category,
          description: item.description,
          availability,
          canRequest: item.ownerId !== user._id && availability === "available",
        };
      });
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const items = await ctx.db
      .query("items")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    return items
      .filter((item) => item.status !== "removed")
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((item) => ({
        _id: item._id,
        name: item.name,
        category: item.category,
        description: item.description,
        status: item.status,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      }));
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [items, users] = await Promise.all([
      ctx.db.query("items").collect(),
      ctx.db.query("users").collect(),
    ]);
    const names = new Map(users.map((user) => [user._id, user]));
    return items
      .filter((item) => item.status !== "removed")
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((item) => {
        const owner = names.get(item.ownerId);
        return {
          _id: item._id,
          name: item.name,
          category: item.category,
          description: item.description,
          status: item.status,
          ownerName: owner?.name ?? "Unknown",
          ownerEmail: owner?.email ?? "",
          createdAt: item.createdAt,
        };
      });
  },
});

export const create = mutation({
  args: {
    name: v.string(),
    category: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const draft = validateItemDraft(args);
    if (!draft.ok) fail("INVALID", draft.message);
    const now = Date.now();
    const itemId = await ctx.db.insert("items", {
      ownerId: user._id,
      name: draft.value.name,
      category: draft.value.category,
      description: draft.value.description,
      status: "available",
      createdAt: now,
      updatedAt: now,
    });
    await record(ctx, {
      kind: "item.created",
      summary: `Listed "${draft.value.name}" in ${draft.value.category}.`,
      actorId: user._id,
      itemId,
    });
    return itemId;
  },
});

export const update = mutation({
  args: {
    itemId: v.id("items"),
    name: v.string(),
    category: v.string(),
    description: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const item = await ctx.db.get(args.itemId);
    if (!item || item.status === "removed") fail("NOT_FOUND", "Item not found.");
    if (!canManageItem({ id: user._id, role: user.role }, item.ownerId)) {
      fail("FORBIDDEN", "You can only edit your own listings.");
    }
    const draft = validateItemDraft(args);
    if (!draft.ok) fail("INVALID", draft.message);
    await ctx.db.patch(item._id, {
      name: draft.value.name,
      category: draft.value.category,
      description: draft.value.description,
      updatedAt: Date.now(),
    });
    await record(ctx, {
      kind: "item.updated",
      summary: `Updated "${draft.value.name}".`,
      actorId: user._id,
      subjectUserId: item.ownerId === user._id ? undefined : item.ownerId,
      itemId: item._id,
    });
    return item._id;
  },
});

export const remove = mutation({
  args: { itemId: v.id("items") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const item = await ctx.db.get(args.itemId);
    if (!item || item.status === "removed") fail("NOT_FOUND", "Item not found.");
    if (!canManageItem({ id: user._id, role: user.role }, item.ownerId)) {
      fail("FORBIDDEN", "You can only remove your own listings.");
    }
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_item", (q) => q.eq("itemId", item._id))
      .collect();
    if (loans.some((loan) => (OPEN_LOAN_STATUSES as readonly string[]).includes(loan.status))) {
      fail("CONFLICT", "Resolve the open loan before removing this item.");
    }
    await ctx.db.patch(item._id, { status: "removed", updatedAt: Date.now() });
    await record(ctx, {
      kind: "item.removed",
      summary: `Removed "${item.name}" from the shelf.`,
      actorId: user._id,
      subjectUserId: item.ownerId === user._id ? undefined : item.ownerId,
      itemId: item._id,
    });
    return item._id;
  },
});
