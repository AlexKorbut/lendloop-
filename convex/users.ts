import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { record } from "./lib/activity";
import { requireAdmin } from "./lib/auth";
import { fail } from "./lib/errors";
import { isBootstrapAdmin } from "./lib/rbac";

export const me = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) return null;
    const user = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    if (!user) return null;
    return {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    };
  },
});

export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) fail("UNAUTHENTICATED", "Sign in required.");
    const email = (identity.email ?? "").trim().toLowerCase();
    const name = (identity.name ?? email ?? "Member").trim() || "Member";
    const now = Date.now();
    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerkId", (q) => q.eq("clerkId", identity.subject))
      .unique();
    const bootstrap = isBootstrapAdmin(email);

    if (!existing) {
      const role = bootstrap ? "admin" : "member";
      const userId = await ctx.db.insert("users", {
        clerkId: identity.subject,
        email,
        name,
        role,
        createdAt: now,
        updatedAt: now,
      });
      await record(ctx, {
        kind: "user.joined",
        summary: `${name} joined LendLoop.`,
        actorId: userId,
      });
      return userId;
    }

    const role = existing.role === "admin" || bootstrap ? "admin" : existing.role;
    await ctx.db.patch(existing._id, { email, name, role, updatedAt: now });
    return existing._id;
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").collect();
    return users
      .map((user) => ({
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const setRole = mutation({
  args: {
    userId: v.id("users"),
    role: v.union(v.literal("admin"), v.literal("member")),
  },
  handler: async (ctx, args) => {
    const actor = await requireAdmin(ctx);
    const target = await ctx.db.get(args.userId);
    if (!target) fail("NOT_FOUND", "User not found.");
    if (target.role === args.role) return target._id;

    if (args.role === "member" && target.role === "admin") {
      const users = await ctx.db.query("users").collect();
      const admins = users.filter((user) => user.role === "admin");
      if (admins.length <= 1) {
        fail("CONFLICT", "The last admin cannot be demoted.");
      }
    }

    await ctx.db.patch(target._id, { role: args.role, updatedAt: Date.now() });
    await record(ctx, {
      kind: "user.role_changed",
      summary: `${actor.name} set ${target.name} to ${args.role}.`,
      actorId: actor._id,
      subjectUserId: target._id,
    });
    return target._id;
  },
});
