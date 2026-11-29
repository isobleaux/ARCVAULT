import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { elevenLabsConfigured, listNarratorVoices } from "@/modules/reader/elevenlabs.server";

/** Tells the reader whether neural voices are available and lists them. */
export async function GET() {
  if (!elevenLabsConfigured()) {
    return NextResponse.json({ enabled: false, signedIn: false, voices: [] });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ enabled: true, signedIn: false, voices: [] });
  }
  try {
    const voices = await listNarratorVoices();
    return NextResponse.json({ enabled: true, signedIn: true, voices });
  } catch (error) {
    console.error("TTS voices error:", error);
    return NextResponse.json({ enabled: true, signedIn: true, voices: [] });
  }
}
