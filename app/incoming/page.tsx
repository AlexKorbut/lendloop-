import { auth } from "@clerk/nextjs/server";
import { IncomingView } from "@/components/incoming-view";

export const dynamic = "force-dynamic";

export default async function IncomingPage() {
  await auth.protect();
  return <IncomingView />;
}
