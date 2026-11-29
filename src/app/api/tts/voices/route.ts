import { NextResponse } from "next/server";
import { elevenLabsConfigured, listNarratorVoices } from "@/modules/reader/elevenlabs.server";

/** Tells the reader whether neural voices are available and lists them. */
export async function GET() {
  if (!elevenLabsConfigured()) {
    return NextResponse.json({ enabled: false, voices: [] });
  }
  try {
    const voices = await listNarratorVoices();
    return NextResponse.json({ enabled: true, voices });
  } catch (error) {
    console.error("TTS voices error:", error);
    return NextResponse.json({ enabled: true, voices: [] });
  }
}
