"use client";

import { SignInButton, UserButton } from "@clerk/nextjs";
import { useConvexAuth, useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { api } from "@/convex/_generated/api";

const LINKS = [
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
  { href: "/activity", label: "Activity" },
];

export function Header() {
  const pathname = usePathname();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const me = useQuery(api.users.me, isAuthenticated ? {} : "skip");
  const counts = useQuery(api.loans.counts, isAuthenticated ? {} : "skip");
  const incoming = counts?.incomingRequested ?? 0;

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-3 px-6 py-4">
        <Link href="/" className="font-serif text-2xl tracking-tight text-ink">
          LendLoop
        </Link>
        <nav className="flex flex-1 flex-wrap items-center gap-1 text-sm">
          <NavLink href="/" active={pathname === "/"}>
            Catalog
          </NavLink>
          {isAuthenticated
            ? LINKS.map((link) => (
                <NavLink key={link.href} href={link.href} active={pathname.startsWith(link.href)}>
                  {link.label}
                  {link.href === "/incoming" && incoming > 0 ? (
                    <span className="ml-1 rounded-full bg-clay px-1.5 text-xs text-white">{incoming}</span>
                  ) : null}
                </NavLink>
              ))
            : null}
          {me?.role === "admin" ? (
            <NavLink href="/admin" active={pathname.startsWith("/admin")}>
              Admin
            </NavLink>
          ) : null}
        </nav>
        <div className="ml-auto">
          {isLoading ? (
            <span className="text-sm text-muted">…</span>
          ) : isAuthenticated ? (
            <UserButton />
          ) : (
            <SignInButton mode="redirect">
              <button className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-paper">Sign in</button>
            </SignInButton>
          )}
        </div>
      </div>
    </header>
  );
}

function NavLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link
      href={href}
      className={`rounded-full px-3 py-1.5 ${active ? "bg-ink text-paper" : "text-muted hover:bg-paper-2 hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}
