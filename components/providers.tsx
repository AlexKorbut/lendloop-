"use client";

import { ClerkProvider, useAuth } from "@clerk/nextjs";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";
import { Header } from "@/components/header";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
const clerkKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

export function Providers({ children }: { children: ReactNode }) {
  if (!convex || !clerkKey) {
    return <SetupScreen />;
  }
  return (
    <ClerkProvider publishableKey={clerkKey}>
      <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
        <Header />
        {children}
      </ConvexProviderWithClerk>
    </ClerkProvider>
  );
}

function SetupScreen() {
  return (
    <main className="mx-auto max-w-xl px-6 py-24">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-pine">LendLoop</p>
      <h1 className="mt-2 font-serif text-4xl text-ink">Add your keys to start.</h1>
      <p className="mt-3 text-muted">
        Copy <code>.env.example</code> to <code>.env.local</code> and fill in the Clerk publishable key
        and Convex URL. The README lists every variable, including the ones that belong on the Convex
        deployment rather than in Next.js.
      </p>
    </main>
  );
}
