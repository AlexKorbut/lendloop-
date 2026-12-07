import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { CATEGORIES, LOAN_STATUSES } from "./lib/constants";

const category = v.union(
  v.literal(CATEGORIES[0]),
  v.literal(CATEGORIES[1]),
  v.literal(CATEGORIES[2]),
  v.literal(CATEGORIES[3]),
  v.literal(CATEGORIES[4]),
  v.literal(CATEGORIES[5]),
  v.literal(CATEGORIES[6]),
  v.literal(CATEGORIES[7]),
);

const loanStatus = v.union(
  v.literal(LOAN_STATUSES[0]),
  v.literal(LOAN_STATUSES[1]),
  v.literal(LOAN_STATUSES[2]),
  v.literal(LOAN_STATUSES[3]),
  v.literal(LOAN_STATUSES[4]),
);

const role = v.union(v.literal("admin"), v.literal("member"));

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    name: v.string(),
    role,
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_clerkId", ["clerkId"]),

  items: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    description: v.string(),
    status: v.union(v.literal("available"), v.literal("on_loan"), v.literal("removed")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_status", ["status"]),

  loans: defineTable({
    itemId: v.id("items"),
    borrowerId: v.id("users"),
    ownerId: v.id("users"),
    status: loanStatus,
    proposedDueDate: v.number(),
    dueDate: v.optional(v.number()),
    note: v.optional(v.string()),
    requestedAt: v.number(),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
    overdueMarkedAt: v.optional(v.number()),
    reminderSentAt: v.optional(v.number()),
    requestNotifiedAt: v.optional(v.number()),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_item", ["itemId"])
    .index("by_status", ["status"]),

  activity: defineTable({
    kind: v.string(),
    summary: v.string(),
    actorId: v.optional(v.id("users")),
    subjectUserId: v.optional(v.id("users")),
    itemId: v.optional(v.id("items")),
    loanId: v.optional(v.id("loans")),
    createdAt: v.number(),
  }).index("by_createdAt", ["createdAt"]),

  idempotency: defineTable({
    key: v.string(),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_key", ["key"]),
});
