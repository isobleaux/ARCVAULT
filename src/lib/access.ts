/**
 * Optional password protection. When APP_PASSWORD is set (e.g. on Vercel), every page
 * and API route requires it; when it's unset (running on your own computer), the app
 * is open. Uses only Web Crypto so it works in the proxy and in route handlers.
 */
export const ACCESS_COOKIE = "listen_access";
export const ACCESS_MAX_AGE = 60 * 60 * 24 * 365; // stay unlocked for a year

export function appPassword(): string {
  return process.env.APP_PASSWORD ?? "";
}

/** The cookie stores a hash of the password, never the password itself. */
export async function accessToken(password: string): Promise<string> {
  const data = new TextEncoder().encode(`listen-access-v1:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Compares without leaking where two strings differ through timing. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hasAccess(cookieValue: string | undefined): Promise<boolean> {
  const password = appPassword();
  if (!password) return true;
  if (!cookieValue) return false;
  return safeEqual(cookieValue, await accessToken(password));
}
