import type { AuthConfig } from "convex/server";

const issuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
if (!issuer && process.env.CONVEX_SITE_URL) {
  console.error("CLERK_JWT_ISSUER_DOMAIN is not set; Clerk tokens will be rejected.");
}

export default {
  providers: [
    {
      domain: issuer ?? "https://clerk.invalid",
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
