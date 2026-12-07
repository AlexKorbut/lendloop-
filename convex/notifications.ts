import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { canonicalJson } from "./lib/canonical";
import { LOAN_REQUESTED_PATH, signPayload } from "./lib/hmac";
import { NOTIFICATION_BACKOFF_MS, sleep } from "./lib/retry";

export const notifyRequested = internalAction({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const context = await ctx.runQuery(internal.loans.getNotificationContext, args);
    if (!context || context.requestNotifiedAt) return;

    const url = process.env.N8N_LOAN_REQUESTED_WEBHOOK_URL;
    if (!url) {
      await ctx.runMutation(internal.activity.recordSystem, {
        kind: "notification.skipped",
        summary: `Skipped the request notification for "${context.itemName}" because n8n is not configured.`,
        actorId: context.borrowerId,
        subjectUserId: context.ownerId,
        itemId: context.itemId,
        loanId: context.loanId,
      });
      return;
    }

    const secret = process.env.LENDLOOP_HMAC_SECRET;
    if (!secret) {
      throw new Error("LENDLOOP_HMAC_SECRET is not set.");
    }

    const body = canonicalJson({
      event: context.event,
      loanId: context.loanId,
      itemId: context.itemId,
      itemName: context.itemName,
      itemCategory: context.itemCategory,
      ownerEmail: context.ownerEmail,
      ownerName: context.ownerName,
      borrowerName: context.borrowerName,
      borrowerEmail: context.borrowerEmail,
      requestedAt: context.requestedAt,
      proposedDueDate: context.proposedDueDate,
      note: context.note,
    });

    let lastDetail = "unknown";
    for (let attempt = 0; attempt < NOTIFICATION_BACKOFF_MS.length; attempt++) {
      await sleep(NOTIFICATION_BACKOFF_MS[attempt] ?? 0);
      const timestamp = Date.now().toString();
      const signature = await signPayload(secret, timestamp, "POST", LOAN_REQUESTED_PATH, body);
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LendLoop-Timestamp": timestamp,
            "X-LendLoop-Signature": signature,
          },
          body,
        });
        if (response.ok) {
          const at = Date.now();
          await ctx.runMutation(internal.loans.markRequestNotified, { loanId: args.loanId, at });
          await ctx.runMutation(internal.activity.recordSystem, {
            kind: "notification.sent",
            summary: `Notified ${context.ownerName} about the request for "${context.itemName}".`,
            actorId: context.borrowerId,
            subjectUserId: context.ownerId,
            itemId: context.itemId,
            loanId: context.loanId,
          });
          return;
        }
        lastDetail = `HTTP ${response.status}`;
        if (response.status < 500 && response.status !== 429) break;
      } catch (error) {
        lastDetail = error instanceof Error ? error.message : "fetch failed";
      }
    }

    await ctx.runMutation(internal.activity.recordSystem, {
      kind: "notification.failed",
      summary: `Could not notify ${context.ownerName} about "${context.itemName}" (${lastDetail}).`,
      actorId: context.borrowerId,
      subjectUserId: context.ownerId,
      itemId: context.itemId,
      loanId: context.loanId,
    });
    throw new Error(`n8n webhook failed: ${lastDetail}`);
  },
});
