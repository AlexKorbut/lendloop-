import { auth } from "@clerk/nextjs/server";
import { AdminView } from "@/components/admin-view";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await auth.protect();
  return <AdminView />;
}
