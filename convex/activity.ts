import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { record } from "./lib/activity";
import { requireUser } from "./lib/auth";

export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db.query("activity").withIndex("by_createdAt").order("desc").take(80);
    const visible =
      user.role === "admin"
        ? rows
        : rows.filter((row) => row.actorId === user._id || row.subjectUserId === user._id);
    return visible.map((row) => ({
      _id: row._id,
      kind: row.kind,
      summary: row.summary,
      createdAt: row.createdAt,
    }));
  },
});

export const recordSystem = internalMutation({
  args: {
    kind: v.string(),
    summary: v.string(),
    actorId: v.optional(v.id("users")),
    subjectUserId: v.optional(v.id("users")),
    itemId: v.optional(v.id("items")),
    loanId: v.optional(v.id("loans")),
  },
  handler: async (ctx, args) => {
    await record(ctx, args);
  },
});
