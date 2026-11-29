import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { elevenLabsConfigured, synthesize } from "@/modules/reader/elevenlabs.server";

const bodySchema = z.object({
  text: z.string().trim().min(1).max(1200),
  voiceId: z.string().regex(/^[A-Za-z0-9_-]{4,64}$/),
  previousText: z.string().max(1200).optional(),
  nextText: z.string().max(1200).optional(),
});

/** Synthesises one narration unit with an ElevenLabs neural voice. */
export async function POST(req: Request) {
  if (!elevenLabsConfigured()) {
    return NextResponse.json({ error: "Premium voices are not configured on this server." }, { status: 503 });
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in to use premium voices." }, { status: 401 });
  }

  let data: z.infer<typeof bodySchema>;
  try {
    data = bodySchema.parse(await req.json());
  } catch (error) {
    const message = error instanceof z.ZodError ? error.issues[0].message : "Invalid request";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    const result = await synthesize(data);
    return NextResponse.json(result, { headers: { "Cache-Control": "private, max-age=86400" } });
  } catch (error) {
    console.error("TTS synthesis error:", error);
    const status = (error as { status?: number }).status;
    const message =
      status === 401
        ? "The premium voice API key was rejected."
        : status === 429
          ? "Premium voice limit reached. Switching to a built-in voice."
          : "Premium voice is unavailable right now.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
