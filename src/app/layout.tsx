import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Listen — PDF to audiobook",
  description: "Import any PDF and have it read aloud like an audiobook, with natural pauses and page turns.",
  applicationName: "Listen",
  appleWebApp: { capable: true, title: "Listen", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
  // Draw under the notch/home bar; the layout pads itself with safe-area insets.
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body className={`${geistSans.variable} antialiased bg-neutral-950 text-white`}>{children}</body>
    </html>
  );
}
