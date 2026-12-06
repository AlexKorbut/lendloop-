import { auth } from "@clerk/nextjs/server";
import { RequestsView } from "@/components/requests-view";

export const dynamic = "force-dynamic";

export default async function RequestsPage() {
  await auth.protect();
  return <RequestsView />;
}
