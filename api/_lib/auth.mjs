import crypto from "node:crypto";

const COOKIE = "psalmen_auth";

export function sessionValue(password) {
  return crypto.createHmac("sha256", password).update("psalmen-studio").digest("hex");
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function readCookie(header, name = COOKIE) {
  for (const part of String(header || "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return rest.join("=");
  }
  return null;
}

export function isAuthorized(cookieHeader, password) {
  if (!password) return false;
  const value = readCookie(cookieHeader);
  return value != null && safeEqual(value, sessionValue(password));
}

export function checkPassword(input, password) {
  return Boolean(password) && safeEqual(input ?? "", password);
}

export function sessionCookie(password) {
  return `${COOKIE}=${sessionValue(password)}; Path=/api/psalmen; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`;
}
