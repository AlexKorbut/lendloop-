import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { record } from "./lib/activity";
import { requireUser } from "./lib/auth";
import { OPEN_LOAN_STATUSES, type LoanStatus } from "./lib/constants";
import { fail } from "./lib/errors";
import { canSystemTransition, canUserTransition, validateDueDate, validateNote } from "./lib/lifecycle";
import { canDecideLoan, canMarkReturned } from "./lib/rbac";
import { parseReminderKey, reminderKey, reminderTimestampInWindow, startOfUtcDay } from "./lib/time";

const OPEN = new Set<string>(OPEN_LOAN_STATUSES);

function actorOf(user: Doc<"users">) {
  return { id: user._id as string, role: user.role };
}

async function loadLoan(ctx: MutationCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  if (!loan) fail("NOT_FOUND", "Request not found.");
  return loan;
}

async function syncItemAvailability(ctx: MutationCtx, itemId: Id<"items">) {
  const item = await ctx.db.get(itemId);
  if (!item || item.status === "removed") return;
  const loans = await ctx.db.query("loans").withIndex("by_item", (q) => q.eq("itemId", itemId)).collect();
  const onLoan = loans.some((loan) => loan.status === "approved" || loan.status === "overdue");
  const status = onLoan ? "on_loan" : "available";
  if (item.status !== status) {
    await ctx.db.patch(item._id, { status, updatedAt: Date.now() });
  }
}

type LoanView = {
  _id: Id<"loans">;
  itemId: Id<"items">;
  itemName: string;
  itemCategory: string;
  status: LoanStatus;
  proposedDueDate: number;
  dueDate?: number;
  note?: string;
  requestedAt: number;
  decidedAt?: number;
  returnedAt?: number;
  reminderSentAt?: number;
  overdueMarkedAt?: number;
  borrowerName?: string;
  borrowerEmail?: string;
  ownerName?: string;
};

function present(
  loan: Doc<"loans">,
  item: Doc<"items"> | null,
  people: Map<Id<"users">, Doc<"users">>,
  audience: "borrower" | "owner" | "admin",
): LoanView {
  const borrower = people.get(loan.borrowerId);
  const owner = people.get(loan.ownerId);
  return {
    _id: loan._id,
    itemId: loan.itemId,
    itemName: item?.name ?? "Removed item",
    itemCategory: item?.category ?? "Other",
    status: loan.status,
    proposedDueDate: loan.proposedDueDate,
    dueDate: loan.dueDate,
    note: loan.note,
    requestedAt: loan.requestedAt,
    decidedAt: loan.decidedAt,
    returnedAt: loan.returnedAt,
    reminderSentAt: loan.reminderSentAt,
    overdueMarkedAt: loan.overdueMarkedAt,
    borrowerName: audience === "borrower" ? undefined : borrower?.name,
    borrowerEmail: audience === "owner" || audience === "admin" ? borrower?.email : undefined,
    ownerName: audience === "owner" ? undefined : owner?.name,
  };
}

async function hydrate(
  ctx: QueryCtx | MutationCtx,
  loans: Doc<"loans">[],
  audience: "borrower" | "owner" | "admin",
): Promise<LoanView[]> {
  const items = await Promise.all(loans.map((loan) => ctx.db.get(loan.itemId)));
  const people = new Map<Id<"users">, Doc<"users">>();
  const ids = loans.flatMap((loan) => [loan.borrowerId, loan.ownerId]);
  for (const id of ids) {
    if (!people.has(id)) {
      const user = await ctx.db.get(id);
      if (user) people.set(id, user);
    }
  }
  return loans
    .map((loan, index) => present(loan, items[index] ?? null, people, audience))
    .sort((a, b) => b.requestedAt - a.requestedAt);
}

export const request = mutation({
  args: {
    itemId: v.id("items"),
    proposedDueDate: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const item = await ctx.db.get(args.itemId);
    if (!item || item.status === "removed") fail("NOT_FOUND", "Item not found.");
    if (item.ownerId === user._id) fail("FORBIDDEN", "You cannot borrow your own item.");
    const due = validateDueDate(args.proposedDueDate);
    if (!due.ok) fail("INVALID", due.message);
    const note = validateNote(args.note);
    if (!note.ok) fail("INVALID", note.message);
    const existing = await ctx.db
      .query("loans")
      .withIndex("by_item", (q) => q.eq("itemId", item._id))
      .collect();
    if (existing.some((loan) => OPEN.has(loan.status))) {
      fail("CONFLICT", "This item already has an open request.");
    }
    const loanId = await ctx.db.insert("loans", {
      itemId: item._id,
      borrowerId: user._id,
      ownerId: item.ownerId,
      status: "requested",
      proposedDueDate: args.proposedDueDate,
      note: note.value,
      requestedAt: Date.now(),
    });
    await record(ctx, {
      kind: "loan.requested",
      summary: `${user.name} requested "${item.name}".`,
      actorId: user._id,
      subjectUserId: item.ownerId,
      itemId: item._id,
      loanId,
    });
    await ctx.scheduler.runAfter(0, internal.notifications.notifyRequested, { loanId });
    return loanId;
  },
});

export const approve = mutation({
  args: {
    loanId: v.id("loans"),
    dueDate: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await loadLoan(ctx, args.loanId);
    if (!canDecideLoan(actorOf(user), loan.ownerId)) {
      fail("FORBIDDEN", "Only the owner or an admin can approve this request.");
    }
    if (!canUserTransition(loan.status, "approved")) {
      fail("CONFLICT", "Only a pending request can be approved.");
    }
    const dueDate = args.dueDate ?? loan.proposedDueDate;
    const due = validateDueDate(dueDate);
    if (!due.ok) fail("INVALID", due.message);
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "approved", dueDate, decidedAt: now });
    await syncItemAvailability(ctx, loan.itemId);
    const item = await ctx.db.get(loan.itemId);
    await record(ctx, {
      kind: "loan.approved",
      summary: `Approved the loan for "${item?.name ?? "item"}".`,
      actorId: user._id,
      subjectUserId: loan.borrowerId,
      itemId: loan.itemId,
      loanId: loan._id,
    });
    return loan._id;
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await loadLoan(ctx, args.loanId);
    if (!canDecideLoan(actorOf(user), loan.ownerId)) {
      fail("FORBIDDEN", "Only the owner or an admin can decline this request.");
    }
    if (!canUserTransition(loan.status, "declined")) {
      fail("CONFLICT", "Only a pending request can be declined.");
    }
    await ctx.db.patch(loan._id, { status: "declined", decidedAt: Date.now() });
    const item = await ctx.db.get(loan.itemId);
    await record(ctx, {
      kind: "loan.declined",
      summary: `Declined the request for "${item?.name ?? "item"}".`,
      actorId: user._id,
      subjectUserId: loan.borrowerId,
      itemId: loan.itemId,
      loanId: loan._id,
    });
    return loan._id;
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const loan = await loadLoan(ctx, args.loanId);
    if (!canMarkReturned(actorOf(user), loan)) {
      fail("FORBIDDEN", "You cannot close this loan.");
    }
    if (!canUserTransition(loan.status, "returned")) {
      fail("CONFLICT", "Only an active loan can be marked returned.");
    }
    const now = Date.now();
    await ctx.db.patch(loan._id, { status: "returned", returnedAt: now });
    await syncItemAvailability(ctx, loan.itemId);
    const item = await ctx.db.get(loan.itemId);
    const counterparty = user._id === loan.borrowerId ? loan.ownerId : loan.borrowerId;
    await record(ctx, {
      kind: "loan.returned",
      summary: `Marked "${item?.name ?? "item"}" as returned.`,
      actorId: user._id,
      subjectUserId: counterparty,
      itemId: loan.itemId,
      loanId: loan._id,
    });
    return loan._id;
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", user._id))
      .collect();
    return hydrate(ctx, loans, "borrower");
  },
});

export const listIncoming = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    return hydrate(ctx, loans, "owner");
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (user.role !== "admin") fail("FORBIDDEN", "Admin role required.");
    const loans = await ctx.db.query("loans").collect();
    return hydrate(ctx, loans, "admin");
  },
});

export const counts = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return { incomingRequested: 0 };
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (!user) return { incomingRequested: 0 };
    const incoming = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", user._id))
      .collect();
    return {
      incomingRequested: incoming.filter((loan) => loan.status === "requested").length,
    };
  },
});

export const getNotificationContext = internalQuery({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan) return null;
    const [item, owner, borrower] = await Promise.all([
      ctx.db.get(loan.itemId),
      ctx.db.get(loan.ownerId),
      ctx.db.get(loan.borrowerId),
    ]);
    if (!item || !owner || !borrower) return null;
    return {
      requestNotifiedAt: loan.requestNotifiedAt ?? null,
      event: "loan.requested" as const,
      loanId: loan._id,
      itemId: item._id,
      itemName: item.name,
      itemCategory: item.category,
      ownerEmail: owner.email,
      ownerName: owner.name,
      borrowerName: borrower.name,
      borrowerEmail: borrower.email,
      requestedAt: loan.requestedAt,
      proposedDueDate: loan.proposedDueDate,
      note: loan.note ?? "",
      ownerId: owner._id,
      borrowerId: borrower._id,
    };
  },
});

export const markRequestNotified = internalMutation({
  args: { loanId: v.id("loans"), at: v.number() },
  handler: async (ctx, args) => {
    const loan = await ctx.db.get(args.loanId);
    if (!loan || loan.requestNotifiedAt) return;
    await ctx.db.patch(loan._id, { requestNotifiedAt: args.at });
  },
});

export const listOverdueForReminder = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const dayStart = startOfUtcDay(now);
    const [approved, overdue] = await Promise.all([
      ctx.db.query("loans").withIndex("by_status", (q) => q.eq("status", "approved")).collect(),
      ctx.db.query("loans").withIndex("by_status", (q) => q.eq("status", "overdue")).collect(),
    ]);
    const due = [...approved.filter((loan) => (loan.dueDate ?? Infinity) < now), ...overdue].filter(
      (loan) => loan.reminderSentAt === undefined || loan.reminderSentAt < dayStart,
    );
    const sliced = due.slice(0, 200);
    return await Promise.all(
      sliced.map(async (loan) => {
        const [item, owner, borrower] = await Promise.all([
          ctx.db.get(loan.itemId),
          ctx.db.get(loan.ownerId),
          ctx.db.get(loan.borrowerId),
        ]);
        return {
          loanId: loan._id,
          itemName: item?.name ?? "Removed item",
          ownerEmail: owner?.email ?? "",
          ownerName: owner?.name ?? "Owner",
          borrowerName: borrower?.name ?? "Borrower",
          borrowerEmail: borrower?.email ?? "",
          dueDate: loan.dueDate ?? null,
          status: loan.status,
          idempotencyKey: reminderKey(loan._id, now),
        };
      }),
    );
  },
});

type ReminderResult = {
  ok: true;
  applied: boolean;
  duplicate: boolean;
  status: LoanStatus;
  reason?: string;
};

export const applyReminder = internalMutation({
  args: {
    loanId: v.id("loans"),
    idempotencyKey: v.string(),
    reminderSentAt: v.number(),
  },
  handler: async (ctx, args): Promise<ReminderResult> => {
    if (args.idempotencyKey.length > 200) fail("INVALID", "Idempotency key is too long.");
    const parsed = parseReminderKey(args.idempotencyKey);
    if (!parsed || parsed.loanId !== args.loanId) {
      fail("INVALID", "Idempotency key does not match this loan.");
    }
    if (!reminderTimestampInWindow(args.reminderSentAt)) {
      fail("INVALID", "reminderSentAt is outside the accepted window.");
    }

    const existing = await ctx.db
      .query("idempotency")
      .withIndex("by_key", (q) => q.eq("key", args.idempotencyKey))
      .unique();
    if (existing) return JSON.parse(existing.body) as ReminderResult;

    const loan = await ctx.db.get(args.loanId);
    if (!loan) fail("NOT_FOUND", "Request not found.");
    const now = Date.now();
    let result: ReminderResult;

    if (loan.status === "approved" && canSystemTransition(loan.status, "overdue")) {
      if (!loan.dueDate || loan.dueDate > now) {
        result = { ok: true, applied: false, duplicate: false, status: loan.status, reason: "not_due" };
      } else {
        await ctx.db.patch(loan._id, {
          status: "overdue",
          overdueMarkedAt: now,
          reminderSentAt: now,
        });
        const item = await ctx.db.get(loan.itemId);
        await record(ctx, {
          kind: "loan.overdue",
          summary: `"${item?.name ?? "Item"}" is overdue.`,
          actorId: loan.ownerId,
          subjectUserId: loan.borrowerId,
          itemId: loan.itemId,
          loanId: loan._id,
        });
        await record(ctx, {
          kind: "loan.reminder_sent",
          summary: `Sent an overdue reminder for "${item?.name ?? "item"}".`,
          actorId: loan.ownerId,
          subjectUserId: loan.borrowerId,
          itemId: loan.itemId,
          loanId: loan._id,
        });
        result = { ok: true, applied: true, duplicate: false, status: "overdue" };
      }
    } else if (loan.status === "overdue") {
      await ctx.db.patch(loan._id, { reminderSentAt: now });
      const item = await ctx.db.get(loan.itemId);
      await record(ctx, {
        kind: "loan.reminder_sent",
        summary: `Sent an overdue reminder for "${item?.name ?? "item"}".`,
        actorId: loan.ownerId,
        subjectUserId: loan.borrowerId,
        itemId: loan.itemId,
        loanId: loan._id,
      });
      result = { ok: true, applied: true, duplicate: false, status: "overdue" };
    } else {
      result = {
        ok: true,
        applied: false,
        duplicate: false,
        status: loan.status,
        reason: "not_remindable",
      };
    }

    await ctx.db.insert("idempotency", {
      key: args.idempotencyKey,
      body: JSON.stringify(result),
      createdAt: now,
    });
    return result;
  },
});
