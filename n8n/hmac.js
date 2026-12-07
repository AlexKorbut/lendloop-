function sign(secret, timestamp, method, path, body) {
  return crypto
    .createHmac("sha256", secret)
    .update(timestamp + "." + method + "." + path + "." + body)
    .digest("hex");
}

function timingSafeEqualHex(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) {
    crypto.timingSafeEqual(left, left);
    return false;
  }
  return crypto.timingSafeEqual(left, right);
}
