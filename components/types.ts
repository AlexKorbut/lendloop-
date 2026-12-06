import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";

export type PublicItem = FunctionReturnType<typeof api.items.listPublic>[number];
export type BrowsableItem = FunctionReturnType<typeof api.items.listBrowsable>[number];
export type OwnedItem = FunctionReturnType<typeof api.items.listMine>[number];
export type AdminItem = FunctionReturnType<typeof api.items.listAll>[number];
export type MyLoan = FunctionReturnType<typeof api.loans.listMine>[number];
export type IncomingLoan = FunctionReturnType<typeof api.loans.listIncoming>[number];
export type AnyLoan = FunctionReturnType<typeof api.loans.listAll>[number];
export type ActivityRow = FunctionReturnType<typeof api.activity.list>[number];
export type MemberRow = FunctionReturnType<typeof api.users.list>[number];
