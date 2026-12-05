import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "proani_session";
export const SESSION_SECONDS = 8 * 3600;

const sign = (data: string, secret: string) => createHmac("sha256", secret).update(data).digest("hex");

export function createToken(userId: string, secret: string, now = Date.now()): string {
  const data = `${userId}.${now + SESSION_SECONDS * 1000}`;
  return `${data}.${sign(data, secret)}`;
}

export function readToken(token: string, secret: string, now = Date.now()): string | null {
  const [userId, expires, signature] = token.split(".");
  if (!userId || !expires || !signature) return null;
  const expected = Buffer.from(sign(`${userId}.${expires}`, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
  return Number(expires) > now ? userId : null;
}
