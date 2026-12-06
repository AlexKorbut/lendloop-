import { convexTest } from "convex-test";
import { describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { canonicalJson } from "./lib/canonical";
import { OVERDUE_LIST_PATH, REMIND_PATH, signPayload } from "./lib/hmac";
import { reminderKey } from "./lib/time";
import { modules } from "./test.setup";

type Tester = ReturnType<typeof convexTest>;

function dayFromNow(days: number) {
  return Date.now() + days * 24 * 60 * 60 * 1000;
}

async function flush(t: Tester) {
  delete process.env.N8N_LOAN_REQUESTED_WEBHOOK_URL;
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval"] });
  try {
    await t.finishAllScheduledFunctions(() => {
      vi.runAllTimers();
    });
  } finally {
    vi.useRealTimers();
  }
}

async function signUp(
  t: Tester,
  identity: { subject: string; name: string; email: string },
) {
  const actor = t.withIdentity(identity);
  await actor.mutation(api.users.store, {});
  const me = await actor.query(api.users.me, {});
  if (!me) throw new Error("user was not stored");
  await flush(t);
  return { actor, me };
}

async function signedFetch(
  t: Tester,
  method: "GET" | "POST",
  path: string,
  body: string,
) {
  const timestamp = Date.now().toString();
  const signature = await signPayload("test-secret", timestamp, method, path, body);
  return t.fetch(path, {
    method,
    headers: {
      "content-type": "application/json",
      "x-lendloop-timestamp": timestamp,
      "x-lendloop-signature": signature,
    },
    ...(method === "GET" ? {} : { body }),
  });
}

describe("lending", () => {
  test("public catalog exposes only name and category", async () => {
    const t = convexTest(schema, modules);
    const { actor } = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
    await actor.mutation(api.items.create, {
      name: "Cordless drill",
      category: "Tools",
      description: "18V, lives in the shed",
    });
    const listed = await t.query(api.items.listPublic, {});
    expect(listed).toHaveLength(1);
    expect(Object.keys(listed[0] ?? {}).sort()).toEqual(["_id", "category", "name"]);
    expect(listed[0]).toMatchObject({ name: "Cordless drill", category: "Tools" });
    expect(JSON.stringify(listed)).not.toContain("shed");
    expect(JSON.stringify(listed)).not.toContain("ada@example.com");
  });

  test("guests cannot create listings and members cannot edit someone else's", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.mutation(api.items.create, { name: "Ladder", category: "Tools" }),
    ).rejects.toThrow(/Sign in/);
    const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
    const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
    const itemId = await ada.actor.mutation(api.items.create, { name: "Ladder", category: "Tools" });
    await expect(
      bob.actor.mutation(api.items.update, { itemId, name: "Stolen ladder", category: "Tools" }),
    ).rejects.toThrow(/own listings/);
    await expect(bob.actor.mutation(api.items.remove, { itemId })).rejects.toThrow(/own listings/);
    const mine = await ada.actor.query(api.items.listMine, {});
    expect(mine.map((item) => item.name)).toEqual(["Ladder"]);
  });

  test("admins can edit any listing and promote members, but not remove the last admin", async () => {
    const previous = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = "ada@example.com";
    try {
      const t = convexTest(schema, modules);
      const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
      const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
      expect(ada.me.role).toBe("admin");
      expect(bob.me.role).toBe("member");
      const itemId = await bob.actor.mutation(api.items.create, { name: "Tent", category: "Outdoor" });
      await ada.actor.mutation(api.items.update, {
        itemId,
        name: "Four-person tent",
        category: "Outdoor",
        description: "poles included",
      });
      await expect(bob.actor.mutation(api.users.setRole, { userId: ada.me._id, role: "member" })).rejects.toThrow(
        /Admin/,
      );
      await ada.actor.mutation(api.users.setRole, { userId: bob.me._id, role: "admin" });
      await ada.actor.mutation(api.users.setRole, { userId: bob.me._id, role: "member" });
      await expect(
        ada.actor.mutation(api.users.setRole, { userId: ada.me._id, role: "member" }),
      ).rejects.toThrow(/last admin/);
      const promoted = await bob.actor.query(api.users.me, {});
      expect(promoted?.role).toBe("member");
    } finally {
      process.env.ADMIN_EMAILS = previous;
    }
  });

  test("bootstrap admins are restored the next time they sync", async () => {
    const previous = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = "ada@example.com,bea@example.com";
    try {
      const t = convexTest(schema, modules);
      const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
      const bea = await signUp(t, { subject: "bea", name: "Bea", email: "bea@example.com" });
      await ada.actor.mutation(api.users.setRole, { userId: bea.me._id, role: "member" });
      await bea.actor.mutation(api.users.store, {});
      expect((await bea.actor.query(api.users.me, {}))?.role).toBe("admin");
    } finally {
      process.env.ADMIN_EMAILS = previous;
    }
  });

  test("borrow flow enforces ownership, a single open request, and return", async () => {
    const t = convexTest(schema, modules);
    const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
    const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
    const cara = await signUp(t, { subject: "cara", name: "Cara", email: "cara@example.com" });
    const itemId = await ada.actor.mutation(api.items.create, {
      name: "Stand mixer",
      category: "Kitchen",
      description: "Heavy",
    });
    await expect(
      ada.actor.mutation(api.loans.request, { itemId, proposedDueDate: dayFromNow(7) }),
    ).rejects.toThrow(/own item/);

    const loanId = await bob.actor.mutation(api.loans.request, {
      itemId,
      proposedDueDate: dayFromNow(7),
      note: "Saturday bake",
    });
    await flush(t);
    await expect(
      cara.actor.mutation(api.loans.request, { itemId, proposedDueDate: dayFromNow(8) }),
    ).rejects.toThrow(/open request/);
    await expect(cara.actor.mutation(api.loans.approve, { loanId })).rejects.toThrow(/owner or an admin/);
    await expect(bob.actor.mutation(api.loans.approve, { loanId })).rejects.toThrow(/owner or an admin/);

    await ada.actor.mutation(api.loans.approve, { loanId });
    const incoming = await ada.actor.query(api.loans.listIncoming, {});
    expect(incoming[0]).toMatchObject({ status: "approved", borrowerName: "Bob", borrowerEmail: "bob@example.com" });
    expect(incoming[0]?.ownerName).toBeUndefined();
    const mine = await ada.actor.query(api.items.listMine, {});
    expect(mine[0]?.status).toBe("on_loan");
    const browsable = await cara.actor.query(api.items.listBrowsable, {});
    expect(browsable[0]).toMatchObject({ canRequest: false, availability: "on_loan" });
    expect(browsable[0]).not.toHaveProperty("ownerId");

    await expect(ada.actor.mutation(api.items.remove, { itemId })).rejects.toThrow(/open loan/);
    await bob.actor.mutation(api.loans.markReturned, { loanId });
    expect((await ada.actor.query(api.items.listMine, {}))[0]?.status).toBe("available");
    await expect(ada.actor.mutation(api.loans.approve, { loanId })).rejects.toThrow(/pending/);

    const again = await cara.actor.mutation(api.loans.request, { itemId, proposedDueDate: dayFromNow(10) });
    await ada.actor.mutation(api.loans.decline, { loanId: again });
    expect((await cara.actor.query(api.loans.listMine, {}))[0]).toMatchObject({
      status: "declined",
      ownerName: "Ada",
    });
    await ada.actor.mutation(api.items.remove, { itemId });
    expect(await t.query(api.items.listPublic, {})).toEqual([]);
  });

  test("an admin can decline a request they do not own", async () => {
    const previous = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = "ada@example.com";
    try {
      const t = convexTest(schema, modules);
      const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
      const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
      const cara = await signUp(t, { subject: "cara", name: "Cara", email: "cara@example.com" });
      const itemId = await bob.actor.mutation(api.items.create, { name: "Kayak", category: "Sports" });
      const loanId = await cara.actor.mutation(api.loans.request, { itemId, proposedDueDate: dayFromNow(5) });
      await ada.actor.mutation(api.loans.decline, { loanId });
      const all = await ada.actor.query(api.loans.listAll, {});
      expect(all[0]).toMatchObject({ status: "declined", ownerName: "Bob", borrowerName: "Cara" });
      await expect(bob.actor.query(api.loans.listAll, {})).rejects.toThrow(/Admin/);
    } finally {
      process.env.ADMIN_EMAILS = previous;
    }
  });

  test("activity is limited to the people involved unless you are an admin", async () => {
    const previous = process.env.ADMIN_EMAILS;
    process.env.ADMIN_EMAILS = "ada@example.com";
    try {
      const t = convexTest(schema, modules);
      const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
      const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
      const cara = await signUp(t, { subject: "cara", name: "Cara", email: "cara@example.com" });
      const itemId = await bob.actor.mutation(api.items.create, { name: "Novel", category: "Books" });
      await cara.actor.mutation(api.loans.request, { itemId, proposedDueDate: dayFromNow(4) });
      await flush(t);
      const bobFeed = await bob.actor.query(api.activity.list, {});
      expect(bobFeed.map((row) => row.kind)).toEqual(
        expect.arrayContaining(["item.created", "loan.requested", "notification.skipped"]),
      );
      const caraFeed = await cara.actor.query(api.activity.list, {});
      expect(caraFeed.some((row) => row.kind === "loan.requested")).toBe(true);
      expect(caraFeed.some((row) => row.kind === "item.created")).toBe(false);
      const adminFeed = await ada.actor.query(api.activity.list, {});
      expect(adminFeed.length).toBeGreaterThan(bobFeed.length);
    } finally {
      process.env.ADMIN_EMAILS = previous;
    }
  });

  test("overdue webhook is signed, idempotent, and server-side only", async () => {
    const previousSecret = process.env.LENDLOOP_HMAC_SECRET;
    process.env.LENDLOOP_HMAC_SECRET = "test-secret";
    try {
      const t = convexTest(schema, modules);
      const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
      const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
      const itemId = await ada.actor.mutation(api.items.create, { name: "Projector", category: "Electronics" });
      const loanId = await bob.actor.mutation(api.loans.request, { itemId, proposedDueDate: dayFromNow(3) });
      await ada.actor.mutation(api.loans.approve, { loanId });
      await t.run(async (ctx) => {
        await ctx.db.patch(loanId, { dueDate: Date.now() - 60_000 });
      });

      const unsigned = await t.fetch(OVERDUE_LIST_PATH, { method: "GET" });
      expect(unsigned.status).toBe(401);

      const stale = await signPayload("test-secret", "1000000000000", "GET", OVERDUE_LIST_PATH, "");
      const staleResponse = await t.fetch(OVERDUE_LIST_PATH, {
        method: "GET",
        headers: { "x-lendloop-timestamp": "1000000000000", "x-lendloop-signature": stale },
      });
      expect(staleResponse.status).toBe(401);

      const listed = await signedFetch(t, "GET", OVERDUE_LIST_PATH, "");
      expect(listed.status).toBe(200);
      const payload = (await listed.json()) as {
        loans: { loanId: string; idempotencyKey: string; ownerEmail: string }[];
      };
      expect(payload.loans).toHaveLength(1);
      expect(payload.loans[0]).toMatchObject({ loanId, ownerEmail: "ada@example.com" });

      const now = Date.now();
      const body = canonicalJson({
        loanId,
        idempotencyKey: payload.loans[0]?.idempotencyKey,
        reminderSentAt: now,
      });
      const bad = await t.fetch(REMIND_PATH, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-lendloop-timestamp": now.toString(),
          "x-lendloop-signature": "00",
        },
        body,
      });
      expect(bad.status).toBe(401);

      const first = await signedFetch(t, "POST", REMIND_PATH, body);
      expect(first.status).toBe(200);
      expect(await first.json()).toMatchObject({ applied: true, status: "overdue", duplicate: false });
      const second = await signedFetch(t, "POST", REMIND_PATH, body);
      expect(second.status).toBe(200);
      expect(await second.json()).toMatchObject({ applied: true, status: "overdue", duplicate: false });

      const loan = await t.run(async (ctx) => ctx.db.get(loanId));
      expect(loan?.status).toBe("overdue");
      expect(loan?.reminderSentAt).toEqual(expect.any(Number));
      const events = await t.run(async (ctx) =>
        ctx.db
          .query("activity")
          .collect()
          .then((rows) => rows.filter((row) => row.kind === "loan.overdue")),
      );
      expect(events).toHaveLength(1);

      const future = await ada.actor.mutation(api.items.create, { name: "Saw", category: "Tools" });
      const futureLoan = await bob.actor.mutation(api.loans.request, {
        itemId: future,
        proposedDueDate: dayFromNow(6),
      });
      await ada.actor.mutation(api.loans.approve, { loanId: futureLoan });
      const notDue = await t.mutation(internal.loans.applyReminder, {
        loanId: futureLoan,
        idempotencyKey: reminderKey(futureLoan, Date.now()),
        reminderSentAt: Date.now(),
      });
      expect(notDue).toMatchObject({ applied: false, reason: "not_due", status: "approved" });

      await bob.actor.mutation(api.loans.markReturned, { loanId });
      const terminal = await t.mutation(internal.loans.applyReminder, {
        loanId,
        idempotencyKey: reminderKey(loanId, Date.now() + 24 * 60 * 60 * 1000),
        reminderSentAt: Date.now(),
      });
      expect(terminal).toMatchObject({ applied: false, reason: "not_remindable", status: "returned" });
    } finally {
      process.env.LENDLOOP_HMAC_SECRET = previousSecret;
    }
  });

  test("a mismatched idempotency key is rejected", async () => {
    process.env.LENDLOOP_HMAC_SECRET = "test-secret";
    const t = convexTest(schema, modules);
    const ada = await signUp(t, { subject: "ada", name: "Ada", email: "ada@example.com" });
    const bob = await signUp(t, { subject: "bob", name: "Bob", email: "bob@example.com" });
    const itemId = await ada.actor.mutation(api.items.create, { name: "Lamp", category: "Other" });
    const loanId: Id<"loans"> = await bob.actor.mutation(api.loans.request, {
      itemId,
      proposedDueDate: dayFromNow(4),
    });
    await expect(
      t.mutation(internal.loans.applyReminder, {
        loanId,
        idempotencyKey: "remind:someone-else:2026-01-01",
        reminderSentAt: Date.now(),
      }),
    ).rejects.toThrow(/does not match/);
  });
});
