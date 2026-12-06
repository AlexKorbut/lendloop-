function canonicalJson(value) {
  if (value === null) return "null";
  const type = typeof value;
  if (type === "string" || type === "boolean") return JSON.stringify(value);
  if (type === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  if (type === "object") {
    const keys = Object.keys(value).sort();
    return (
      "{" +
      keys.map((key) => JSON.stringify(key) + ":" + canonicalJson(value[key])).join(",") +
      "}"
    );
  }
  throw new Error("Unsupported value: " + type);
}
