import { auth } from "@clerk/nextjs/server";
import { ListingsView } from "@/components/listings-view";

export const dynamic = "force-dynamic";

export default async function ListingsPage() {
  await auth.protect();
  return <ListingsView />;
}
