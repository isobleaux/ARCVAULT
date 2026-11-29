"use client";

export type VoiceProvider = "browser" | "elevenlabs";

export interface VoiceOption {
  /** "browser:<voiceURI>" or "elevenlabs:<voice_id>" */
  key: string;
  provider: VoiceProvider;
  label: string;
  detail: string;
  lang: string;
  /** Higher sounds more natural. Used to pick a sensible default. */
  score: number;
}

// macOS ships joke voices that should never be offered for narration.
const NOVELTY_NAMES = [
  "albert", "bad news", "bahh", "bells", "boing", "bubbles", "cellos", "deranged", "good news",
  "hysterical", "jester", "organ", "pipe organ", "superstar", "trinoids", "whisper", "wobble", "zarvox",
];

function scoreBrowserVoice(v: SpeechSynthesisVoice, preferredLang: string): number {
  let score = 0;
  const name = v.name.toLowerCase();
  if (/natural|neural|premium|enhanced|siri/.test(name)) score += 4;
  if (/google/.test(name)) score += 2;
  if (!v.localService) score += 1;
  const lang = v.lang.toLowerCase();
  if (lang === preferredLang.toLowerCase()) score += 3;
  else if (lang.split("-")[0] === preferredLang.toLowerCase().split("-")[0]) score += 2;
  if (lang.startsWith("en")) score += 1;
  if (/compact|espeak/.test(name)) score -= 3;
  return score;
}

export function browserVoiceOptions(): VoiceOption[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  const preferred = navigator.language || "en-US";
  return window.speechSynthesis
    .getVoices()
    .filter((v) => {
      const n = v.name.toLowerCase();
      return !NOVELTY_NAMES.some((x) => n === x || n.startsWith(`${x} `));
    })
    .map((v) => {
      const quality = /natural|neural|premium|enhanced|siri/i.test(v.name) || /google/i.test(v.name)
        ? "High quality"
        : "Standard";
      return {
        key: `browser:${v.voiceURI}`,
        provider: "browser" as const,
        label: v.name
          .replace(/^Microsoft\s+/, "")
          .replace(/\s+Online \(Natural\)/, " (Natural)")
          .replace(/\s+-\s+[^-]+$/, ""),
        detail: `${quality} · ${v.lang}`,
        lang: v.lang,
        score: scoreBrowserVoice(v, preferred),
      };
    })
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
}

export function findBrowserVoice(key: string): SpeechSynthesisVoice | null {
  if (!key.startsWith("browser:") || typeof window === "undefined") return null;
  const uri = key.slice("browser:".length);
  return window.speechSynthesis.getVoices().find((v) => v.voiceURI === uri) ?? null;
}

/** Resolves once the browser has loaded its voice list (Chrome loads it asynchronously). */
export function whenBrowserVoicesReady(timeoutMs = 2500): Promise<void> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve();
  if (window.speechSynthesis.getVoices().length) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      window.speechSynthesis.removeEventListener("voiceschanged", done);
      resolve();
    };
    window.speechSynthesis.addEventListener("voiceschanged", done);
    setTimeout(done, timeoutMs);
  });
}

export interface PremiumVoicesResponse {
  enabled: boolean;
  signedIn: boolean;
  voices: { id: string; name: string; description: string }[];
}

export async function fetchPremiumVoices(): Promise<{ options: VoiceOption[]; status: PremiumVoicesResponse }> {
  const empty = { enabled: false, signedIn: false, voices: [] };
  try {
    const res = await fetch("/api/tts/voices");
    if (!res.ok) return { options: [], status: empty };
    const status = (await res.json()) as PremiumVoicesResponse;
    const options = status.voices.map((v) => ({
      key: `elevenlabs:${v.id}`,
      provider: "elevenlabs" as const,
      label: v.name,
      detail: v.description ? `Neural · ${v.description}` : "Neural",
      lang: "en",
      score: 100,
    }));
    return { options: status.signedIn ? options : [], status };
  } catch {
    return { options: [], status: empty };
  }
}
