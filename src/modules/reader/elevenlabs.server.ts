const API = "https://api.elevenlabs.io/v1";

export function elevenLabsConfigured(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY);
}

function headers() {
  return {
    "xi-api-key": process.env.ELEVENLABS_API_KEY ?? "",
    "Content-Type": "application/json",
  };
}

export interface NarratorVoice {
  id: string;
  name: string;
  description: string;
}

let voiceCache: { at: number; voices: NarratorVoice[] } | null = null;

export async function listNarratorVoices(): Promise<NarratorVoice[]> {
  if (voiceCache && Date.now() - voiceCache.at < 10 * 60 * 1000) return voiceCache.voices;
  const res = await fetch(`${API}/voices`, { headers: headers(), cache: "no-store" });
  if (!res.ok) throw new Error(`ElevenLabs voices request failed (${res.status})`);
  const body = (await res.json()) as {
    voices: { voice_id: string; name: string; labels?: Record<string, string>; category?: string }[];
  };
  const voices = body.voices.map((v) => {
    const l = v.labels ?? {};
    const description = [l.gender, l.accent, l.description ?? l.descriptive, l.use_case]
      .filter(Boolean)
      .join(", ");
    return { id: v.voice_id, name: v.name.split(" - ")[0], description };
  });
  // Voices tagged for narration first, then alphabetical.
  const narration = (v: NarratorVoice) => (/narrat|audiobook|storytell/i.test(v.description) ? 0 : 1);
  voices.sort((a, b) => narration(a) - narration(b) || a.name.localeCompare(b.name));
  voiceCache = { at: Date.now(), voices };
  return voices;
}

export interface SynthesisResult {
  audioBase64: string;
  mimeType: string;
  alignment: { characters: string[]; starts: number[] } | null;
}

export async function synthesize(opts: {
  text: string;
  voiceId: string;
  previousText?: string;
  nextText?: string;
}): Promise<SynthesisResult> {
  const model = process.env.ELEVENLABS_MODEL_ID || "eleven_multilingual_v2";
  const res = await fetch(
    `${API}/text-to-speech/${encodeURIComponent(opts.voiceId)}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        text: opts.text,
        model_id: model,
        previous_text: opts.previousText || undefined,
        next_text: opts.nextText || undefined,
        voice_settings: {
          stability: 0.5,
          similarity_boost: 0.75,
          style: 0,
          use_speaker_boost: true,
        },
      }),
    },
  );
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const err = new Error(`ElevenLabs synthesis failed (${res.status}): ${detail.slice(0, 300)}`);
    (err as Error & { status?: number }).status = res.status;
    throw err;
  }
  const body = (await res.json()) as {
    audio_base64: string;
    alignment?: { characters: string[]; character_start_times_seconds: number[] } | null;
  };
  return {
    audioBase64: body.audio_base64,
    mimeType: "audio/mpeg",
    alignment: body.alignment
      ? { characters: body.alignment.characters, starts: body.alignment.character_start_times_seconds }
      : null,
  };
}
