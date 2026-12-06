import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "edge",
          environment: "edge-runtime",
          include: ["convex/**/*.test.ts", "tests/**/*.test.ts"],
          exclude: ["tests/n8n-workflows.test.ts"],
          server: {
            deps: {
              inline: ["convex-test"],
            },
          },
        },
      },
      {
        test: {
          name: "node",
          environment: "node",
          include: ["tests/n8n-workflows.test.ts"],
        },
      },
    ],
  },
});
