import { describe, expect, test } from "vitest";
import { canonicalJson } from "../convex/lib/canonical";
import {
  LOAN_REQUESTED_PATH,
  MAX_SKEW_MS,
  signJson,
  signPayload,
  verifySignature,
} from "../convex/lib/hmac";

const secret = "test-secret";

describe("canonicalJson", () => {
  test("sorts object keys and omits whitespace", () => {
    expect(canonicalJson({ b: 1, a: { d: true, c: "x" } })).toBe(
      '{"a":{"c":"x","d":true},"b":1}',
    );
  });

  test("preserves array order", () => {
    expect(canonicalJson(["b", "a"])).toBe('["b","a"]');
  });

  test("rejects undefined and non-finite numbers", () => {
    expect(() => canonicalJson({ a: undefined })).toThrow(/Unsupported value/);
    expect(() => canonicalJson(Number.NaN)).toThrow(/Non-finite/);
  });
});

describe("hmac", () => {
  test("round-trips a canonical body", async () => {
    const timestamp = Date.now().toString();
    const { body, signature } = await signJson({
      secret,
      timestamp,
      method: "POST",
      path: LOAN_REQUESTED_PATH,
      value: { b: 1, a: "ok" },
    });
    expect(body).toBe('{"a":"ok","b":1}');
    const result = await verifySignature({
      secret,
      timestamp,
      signature,
      method: "post",
      path: LOAN_REQUESTED_PATH,
      body,
    });
    expect(result).toEqual({ ok: true });
  });

  test("accepts a sha256= prefix and uppercase hex", async () => {
    const timestamp = Date.now().toString();
    const body = canonicalJson({ ok: true });
    const signature = (await signPayload(secret, timestamp, "POST", "/n8n/loans/remind", body)).toUpperCase();
    const result = await verifySignature({
      secret,
      timestamp,
      signature: `sha256=${signature}`,
      method: "POST",
      path: "/n8n/loans/remind",
      body,
    });
    expect(result).toEqual({ ok: true });
  });

  test("rejects a tampered body, path, method, and secret", async () => {
    const timestamp = Date.now().toString();
    const body = canonicalJson({ loanId: "abc" });
    const signature = await signPayload(secret, timestamp, "POST", "/n8n/loans/remind", body);
    expect(
      await verifySignature({ secret, timestamp, signature, method: "POST", path: "/n8n/loans/remind", body: body + " " }),
    ).toMatchObject({ ok: false, reason: "invalid_signature" });
    expect(
      await verifySignature({ secret, timestamp, signature, method: "POST", path: "/other", body }),
    ).toMatchObject({ ok: false, reason: "invalid_signature" });
    expect(
      await verifySignature({ secret, timestamp, signature, method: "GET", path: "/n8n/loans/remind", body }),
    ).toMatchObject({ ok: false, reason: "invalid_signature" });
    expect(
      await verifySignature({ secret: "other", timestamp, signature, method: "POST", path: "/n8n/loans/remind", body }),
    ).toMatchObject({ ok: false, reason: "invalid_signature" });
  });

  test("rejects missing and stale timestamps", async () => {
    const body = "";
    const timestamp = Date.now().toString();
    const signature = await signPayload(secret, timestamp, "GET", "/n8n/loans/overdue", body);
    expect(
      await verifySignature({ secret, timestamp: null, signature, method: "GET", path: "/n8n/loans/overdue", body }),
    ).toMatchObject({ reason: "missing_timestamp" });
    expect(
      await verifySignature({ secret, timestamp, signature: null, method: "GET", path: "/n8n/loans/overdue", body }),
    ).toMatchObject({ reason: "missing_signature" });
    expect(
      await verifySignature({
        secret: undefined,
        timestamp,
        signature,
        method: "GET",
        path: "/n8n/loans/overdue",
        body,
      }),
    ).toMatchObject({ reason: "missing_secret" });
    const stale = (Date.now() - MAX_SKEW_MS - 1000).toString();
    const staleSignature = await signPayload(secret, stale, "GET", "/n8n/loans/overdue", body);
    expect(
      await verifySignature({
        secret,
        timestamp: stale,
        signature: staleSignature,
        method: "GET",
        path: "/n8n/loans/overdue",
        body,
      }),
    ).toMatchObject({ reason: "stale_timestamp" });
  });

  test("rejects a signature whose length differs", async () => {
    const timestamp = Date.now().toString();
    const result = await verifySignature({
      secret,
      timestamp,
      signature: "abcd",
      method: "GET",
      path: "/n8n/loans/overdue",
      body: "",
    });
    expect(result).toMatchObject({ ok: false, reason: "invalid_signature" });
  });
});
