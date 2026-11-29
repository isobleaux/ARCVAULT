import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Listen — ArcVault Reader",
  description: "Import any PDF and have it read aloud like an audiobook.",
};

export default function ReaderLayout({ children }: { children: React.ReactNode }) {
  return children;
}
