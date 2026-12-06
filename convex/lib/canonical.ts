/**
 * Deterministic JSON used as the HMAC payload.
 * Objects keys are sorted, whitespace is omitted, and undefined is rejected
 * so a dropped field cannot sneak into a signature.
 */
export function canonicalJson(value: unknown): string {
  return stringify(value);
}

function stringify(value: unknown): string {
  if (value === null) return "null";
  const type = typeof value;
  if (type === "string" || type === "boolean") return JSON.stringify(value);
  if (type === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stringify(item)).join(",")}]`;
  }
  if (type === "object") {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys
      .map((key) => `${JSON.stringify(key)}:${stringify(record[key])}`)
      .join(",")}}`;
  }
  throw new Error(`Unsupported value: ${type}`);
}
