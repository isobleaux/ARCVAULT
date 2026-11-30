import { NextResponse, type NextRequest } from "next/server";
import { ACCESS_COOKIE, hasAccess } from "@/lib/access";

/** Sends visitors to the unlock screen until they've entered APP_PASSWORD. */
export async function proxy(req: NextRequest) {
  if (await hasAccess(req.cookies.get(ACCESS_COOKIE)?.value)) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Enter the app password first." }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = "";
  const next = req.nextUrl.pathname + req.nextUrl.search;
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except the unlock screen itself and the files a home-screen icon needs.
  matcher: [
    "/((?!unlock|api/unlock|_next/static|_next/image|icon.png|apple-icon.png|icon-192.png|icon-512.png|manifest.webmanifest|favicon.ico).*)",
  ],
};
