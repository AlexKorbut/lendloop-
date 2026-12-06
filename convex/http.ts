import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { OVERDUE_LIST_PATH, REMIND_PATH } from "./lib/hmac";
import { json, verifyHttpRequest } from "./lib/httpAuth";

const listOverdue = httpAction(async (ctx, request) => {
  const verified = await verifyHttpRequest(request, OVERDUE_LIST_PATH);
  if (!verified.ok) return verified.response;
  const loans = await ctx.runQuery(internal.loans.listOverdueForReminder, {});
  return json({ ok: true, generatedAt: Date.now(), loans });
});

const remind = httpAction(async (ctx, request) => {
  const verified = await verifyHttpRequest(request, REMIND_PATH);
  if (!verified.ok) return verified.response;
  const body = verified.json;
  if (!isRemindBody(body)) {
    return json({ ok: false, error: "invalid_body" }, 400);
  }
  try {
    const result = await ctx.runMutation(internal.loans.applyReminder, {
      loanId: body.loanId as Id<"loans">,
      idempotencyKey: body.idempotencyKey,
      reminderSentAt: body.reminderSentAt,
    });
    return json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "rejected";
    console.error("Reminder write-back rejected", message);
    return json({ ok: false, error: "rejected" }, 400);
  }
});

function isRemindBody(value: unknown): value is {
  loanId: string;
  idempotencyKey: string;
  reminderSentAt: number;
} {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.loanId === "string" &&
    typeof record.idempotencyKey === "string" &&
    typeof record.reminderSentAt === "number"
  );
}

const http = httpRouter();

http.route({
  path: OVERDUE_LIST_PATH,
  method: "GET",
  handler: listOverdue,
});

http.route({
  path: REMIND_PATH,
  method: "POST",
  handler: remind,
});

export default http;
