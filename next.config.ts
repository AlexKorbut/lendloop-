import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Clerk sessions and Convex queries are request-time data, so the app
  // stays fully dynamic instead of using Cache Components.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
