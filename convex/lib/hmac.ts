import { canonicalJson } from "./canonical";

/** Reject signatures older or newer than this. Stops captured requests from being replayed. */
export const MAX_SKEW_MS = 5 * 60 * 1000;

/** Logical path signed by Convex when it calls the n8n loan-requested webhook. */
export const LOAN_REQUESTED_PATH = "loan-requested";

export const OVERDUE_LIST_PATH = "/n8n/loans/overdue";
export const REMIND_PATH = "/n8n/loans/remind";

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export function signedPayload(
  timestamp: string,
  method: string,
  path: string,
  body: string,
): string {
  return `${timestamp}.${method.toUpperCase()}.${path}.${body}`;
}

export async function signPayload(
  secret: string,
  timestamp: string,
  method: string,
  path: string,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(signedPayload(timestamp, method, path, body)),
  );
  return bytesToHex(signature);
}

export async function verifySignature(options: {
  secret: string | undefined;
  timestamp: string | null;
  signature: string | null;
  method: string;
  path: string;
  body: string;
  now?: number;
}): Promise<VerifyResult> {
  if (!options.secret) return { ok: false, reason: "missing_secret" };
  if (!options.timestamp) return { ok: false, reason: "missing_timestamp" };
  if (!options.signature) return { ok: false, reason: "missing_signature" };
  if (!/^\d{11,16}$/.test(options.timestamp)) {
    return { ok: false, reason: "stale_timestamp" };
  }
  const now = options.now ?? Date.now();
  const stamped = Number(options.timestamp);
  if (Math.abs(now - stamped) > MAX_SKEW_MS) {
    return { ok: false, reason: "stale_timestamp" };
  }
  const expected = await signPayload(
    options.secret,
    options.timestamp,
    options.method,
    options.path,
    options.body,
  );
  const provided = options.signature.trim().toLowerCase().replace(/^sha256=/, "");
  if (!timingSafeEqual(expected, provided)) {
    return { ok: false, reason: "invalid_signature" };
  }
  return { ok: true };
}

export async function signJson(options: {
  secret: string;
  timestamp: string;
  method: string;
  path: string;
  value: unknown;
}): Promise<{ body: string; signature: string }> {
  const body = canonicalJson(options.value);
  const signature = await signPayload(
    options.secret,
    options.timestamp,
    options.method,
    options.path,
    body,
  );
  return { body, signature };
}

function bytesToHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function timingSafeEqual(left: string, right: string): boolean {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  const length = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < length; i++) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}
