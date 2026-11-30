import { NextResponse } from "next/server";
import { ACCESS_COOKIE, ACCESS_MAX_AGE, accessToken, appPassword, safeEqual } from "@/lib/access";

export async function POST(req: Request) {
  const password = appPassword();
  if (!password) return NextResponse.json({ ok: true });

  const body = (await req.json().catch(() => ({}))) as { password?: unknown };
  const attempt = typeof body.password === "string" ? body.password : "";
  const expected = await accessToken(password);
  const given = await accessToken(attempt);

  if (!safeEqual(given, expected)) {
    // Slow down guessing.
    await new Promise((r) => setTimeout(r, 1000));
    return NextResponse.json({ error: "That password isn't right." }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(ACCESS_COOKIE, expected, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && new URL(req.url).protocol === "https:",
    path: "/",
    maxAge: ACCESS_MAX_AGE,
  });
  return res;
}
