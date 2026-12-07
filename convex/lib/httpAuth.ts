import { verifySignature } from "./hmac";

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function verifyHttpRequest(
  request: Request,
  path: string,
): Promise<{ ok: true; json: unknown } | { ok: false; response: Response }> {
  const secret = process.env.LENDLOOP_HMAC_SECRET;
  const body = await request.text();
  const result = await verifySignature({
    secret,
    timestamp: request.headers.get("x-lendloop-timestamp"),
    signature: request.headers.get("x-lendloop-signature"),
    method: request.method,
    path,
    body,
  });
  if (!result.ok) {
    const status = result.reason === "missing_secret" ? 500 : 401;
    return { ok: false, response: json({ ok: false, error: result.reason }, status) };
  }
  if (!body) return { ok: true, json: null };
  try {
    return { ok: true, json: JSON.parse(body) as unknown };
  } catch {
    return { ok: false, response: json({ ok: false, error: "invalid_json" }, 400) };
  }
}
