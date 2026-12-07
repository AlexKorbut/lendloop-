import { auth } from "@clerk/nextjs/server";
import { ActivityView } from "@/components/activity-view";

export const dynamic = "force-dynamic";

export default async function ActivityPage() {
  await auth.protect();
  return <ActivityView />;
}
