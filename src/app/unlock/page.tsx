import { UnlockForm } from "@/components/UnlockForm";

export const metadata = { title: "Listen — Enter password" };

export default async function UnlockPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  // Only allow returning to a page on this site.
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return <UnlockForm next={safeNext} />;
}
