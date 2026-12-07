import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { canonicalJson } from "../convex/lib/canonical";

const root = join(process.cwd(), "n8n");
const canonicalSource = readFileSync(join(root, "canonical.js"), "utf8");
const workflows = ["request-notification.json", "overdue-reminders.json", "error-handler.json"].map((file) => ({
  file,
  workflow: JSON.parse(readFileSync(join(root, file), "utf8")) as {
    id?: string;
    name: string;
    nodes: { name: string; type: string; parameters: Record<string, unknown> }[];
    connections: Record<string, unknown>;
    settings: { errorWorkflow?: string; timezone?: string };
  },
}));

describe("n8n workflows", () => {
  test("canonical JSON in the workflows matches the Convex helper", () => {
    const fromN8n = new Function(`${canonicalSource}; return canonicalJson;`)() as (value: unknown) => string;
    const sample = { b: 1, a: { d: false, c: ["z", "a"] }, note: 'say "hi"' };
    expect(fromN8n(sample)).toBe(canonicalJson(sample));
    for (const { file, workflow } of workflows) {
      const embedded = workflow.nodes.some((node) => {
        const code = node.parameters.jsCode;
        return typeof code === "string" && code.includes("function canonicalJson");
      });
      if (file === "error-handler.json") {
        expect(embedded).toBe(false);
      } else {
        expect(embedded, file).toBe(true);
        const code = workflow.nodes
          .map((node) => node.parameters.jsCode)
          .find((value) => typeof value === "string" && value.includes("function canonicalJson"));
        expect(code).toContain(canonicalSource.trim());
      }
    }
  });

  test("both directions are signed and failures use the error workflow", () => {
    const request = workflows.find((entry) => entry.file === "request-notification.json")?.workflow;
    const overdue = workflows.find((entry) => entry.file === "overdue-reminders.json")?.workflow;
    const error = workflows.find((entry) => entry.file === "error-handler.json")?.workflow;
    expect(request?.settings.errorWorkflow).toBe(error?.id);
    expect(overdue?.settings.errorWorkflow).toBe(error?.id);
    expect(error?.nodes.some((node) => node.type === "n8n-nodes-base.errorTrigger")).toBe(true);
    const requestCode = JSON.stringify(request);
    expect(requestCode).toContain("loan-requested");
    expect(requestCode).toContain("X-LendLoop-Signature");
    const overdueCode = JSON.stringify(overdue);
    expect(overdueCode).toContain("/n8n/loans/overdue");
    expect(overdueCode).toContain("/n8n/loans/remind");
    expect(overdueCode).toContain("idempotencyKey");
    const waits = (overdue?.nodes ?? [])
      .filter((node) => node.type === "n8n-nodes-base.wait")
      .map((node) => node.parameters.amount);
    expect(waits).toEqual(expect.arrayContaining([1, 2, 4]));
    for (const workflow of workflows) {
      const names = workflow.workflow.nodes.map((node) => node.name);
      expect(new Set(names).size).toBe(names.length);
      expect(JSON.stringify(workflow.workflow)).not.toMatch(/sk_live_|pk_live_|BEGIN [A-Z ]+PRIVATE KEY/);
    }
  });
});
