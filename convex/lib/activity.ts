import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

export async function record(
  ctx: MutationCtx,
  entry: {
    kind: string;
    summary: string;
    actorId?: Id<"users">;
    subjectUserId?: Id<"users">;
    itemId?: Id<"items">;
    loanId?: Id<"loans">;
  },
) {
  await ctx.db.insert("activity", { ...entry, createdAt: Date.now() });
}
