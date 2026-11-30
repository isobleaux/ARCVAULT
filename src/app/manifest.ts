import type { MetadataRoute } from "next";

/** Lets "Add to Home Screen" install Listen as a full-screen app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Listen — PDF to audiobook",
    short_name: "Listen",
    description: "Import any PDF and have it read aloud like an audiobook.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0a0a",
    theme_color: "#0a0a0a",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
