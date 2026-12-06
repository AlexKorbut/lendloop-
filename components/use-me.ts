"use client";

import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { messageFrom } from "@/lib/errors";

export function useMe() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const store = useMutation(api.users.store);
  const [syncError, setSyncError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || me !== null || syncError) return;
    let cancelled = false;
    store().catch((error: unknown) => {
      if (!cancelled) setSyncError(messageFrom(error));
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, me, store, syncError]);

  return {
    me: me ?? null,
    syncError,
    isLoading: isLoading || (isAuthenticated && me === undefined) || (isAuthenticated && me === null && !syncError),
  };
}
