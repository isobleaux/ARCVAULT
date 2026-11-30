"use client";

import { findBrowserVoice } from "./voices";

export interface SpeakRequest {
  text: string;
  /** Neighbouring text helps neural voices keep intonation consistent across units. */
  previousText?: string;
  nextText?: string;
  rate: number;
  cacheKey?: string;
}

export type SpeakOutcome = "ended" | "stopped";

export interface Speaker {
  readonly kind: "browser" | "elevenlabs";
  /** Can pause mid-sentence and resume exactly where it left off. */
  readonly canPauseNatively: boolean;
  speak(req: SpeakRequest, onChar: (charIndex: number) => void): Promise<SpeakOutcome>;
  stop(): void;
  pause(): void;
  resume(): void;
  setRate(rate: number): void;
  prefetch(reqs: SpeakRequest[]): void;
  /** Call synchronously inside a tap/click: iPhones only allow audio started by a gesture. */
  unlock(): void;
  dispose(): void;
}

// ─── Built-in browser voices (Web Speech API) ───────────────

export class BrowserSpeaker implements Speaker {
  readonly kind = "browser" as const;
  readonly canPauseNatively = false; // pause()/resume() are unreliable in Chrome & Android
  private current: SpeechSynthesisUtterance | null = null;
  private finish: ((o: SpeakOutcome) => void) | null = null;

  constructor(private voiceKey: string) {}

  speak(req: SpeakRequest, onChar: (charIndex: number) => void): Promise<SpeakOutcome> {
    const synth = window.speechSynthesis;
    this.stop();
    return new Promise<SpeakOutcome>((resolve) => {
      const u = new SpeechSynthesisUtterance(req.text);
      const voice = findBrowserVoice(this.voiceKey);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      }
      u.rate = Math.min(Math.max(req.rate, 0.5), 3);
      u.pitch = 1;

      let settled = false;
      // Some engines never fire `end`; don't let narration hang forever.
      const expectedMs = (req.text.length * 85) / u.rate + 8000;
      const watchdog = window.setTimeout(() => done("ended"), expectedMs);

      const done = (o: SpeakOutcome) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(watchdog);
        if (this.current === u) {
          this.current = null;
          this.finish = null;
        }
        resolve(o);
      };

      u.onboundary = (e) => {
        if (e.name === "word" || e.name === undefined) onChar(e.charIndex);
      };
      u.onend = () => done("ended");
      u.onerror = (e) => done(e.error === "interrupted" || e.error === "canceled" ? "stopped" : "ended");

      this.current = u; // keep a reference: Chrome drops events for GC'd utterances
      this.finish = done;
      synth.speak(u);
      // Chrome occasionally starts in a paused state after cancel().
      if (synth.paused) synth.resume();
    });
  }

  stop(): void {
    const finish = this.finish;
    this.finish = null;
    this.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    finish?.("stopped");
  }

  pause(): void {
    this.stop();
  }
  resume(): void {}
  setRate(): void {}
  prefetch(): void {}
  unlock(): void {}
  dispose(): void {
    this.stop();
  }
}

// ─── ElevenLabs neural voices (via our /api/tts proxy) ──────

interface Clip {
  url: string;
  /** Speech-text character index for each alignment entry, with its start time. */
  charStarts: { index: number; time: number }[];
}

export class TtsRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

// One audio element shared by every neural voice: once a tap has unlocked it on iOS,
// switching voices mid-book keeps working.
let audioEl: HTMLAudioElement | null = null;
let audioUnlocked = false;
function sharedAudio(): HTMLAudioElement {
  if (!audioEl) {
    audioEl = new Audio();
    audioEl.preload = "auto";
    audioEl.setAttribute("playsinline", "");
  }
  return audioEl;
}

export class ElevenLabsSpeaker implements Speaker {
  readonly kind = "elevenlabs" as const;
  readonly canPauseNatively = true;
  private audio: HTMLAudioElement;
  private cache = new Map<string, Promise<Clip>>();
  private order: string[] = [];
  private raf = 0;
  private finish: ((o: SpeakOutcome) => void) | null = null;
  private rate = 1;

  constructor(private voiceId: string) {
    this.audio = sharedAudio();
  }

  private key(req: SpeakRequest) {
    return `${this.voiceId}:${req.cacheKey ?? req.text}`;
  }

  private load(req: SpeakRequest): Promise<Clip> {
    const key = this.key(req);
    const hit = this.cache.get(key);
    if (hit) return hit;
    const p = (async () => {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: req.text,
          voiceId: this.voiceId,
          previousText: req.previousText,
          nextText: req.nextText,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new TtsRequestError(body.error ?? `Voice service error (${res.status})`, res.status);
      }
      const body = (await res.json()) as {
        audioBase64: string;
        mimeType: string;
        alignment: { characters: string[]; starts: number[] } | null;
      };
      const bytes = Uint8Array.from(atob(body.audioBase64), (c) => c.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: body.mimeType }));
      const charStarts: Clip["charStarts"] = [];
      if (body.alignment) {
        let idx = 0;
        body.alignment.characters.forEach((ch, i) => {
          charStarts.push({ index: idx, time: body.alignment!.starts[i] });
          idx += ch.length;
        });
      }
      return { url, charStarts };
    })();
    p.catch(() => this.cache.delete(key));
    this.cache.set(key, p);
    this.order.push(key);
    this.trim();
    return p;
  }

  private trim() {
    while (this.order.length > 16) {
      const old = this.order.shift()!;
      const p = this.cache.get(old);
      this.cache.delete(old);
      p?.then((clip) => URL.revokeObjectURL(clip.url)).catch(() => {});
    }
  }

  prefetch(reqs: SpeakRequest[]): void {
    for (const r of reqs) this.load(r).catch(() => {});
  }

  unlock(): void {
    if (audioUnlocked) return;
    audioUnlocked = true;
    // Playing a silent clip during the tap lets later play() calls (after a network
    // fetch) succeed on iOS Safari, which otherwise blocks them.
    this.audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";
    void this.audio.play().catch(() => {});
  }

  async speak(req: SpeakRequest, onChar: (charIndex: number) => void): Promise<SpeakOutcome> {
    this.stop();
    let cancelled = false;
    const outcome = new Promise<SpeakOutcome>((resolve) => {
      this.finish = (o) => {
        cancelled = true;
        resolve(o);
      };
    });
    const clip = await Promise.race([this.load(req), outcome.then(() => null)]);
    if (!clip || cancelled) return "stopped";

    const audio = this.audio;
    audio.src = clip.url;
    audio.playbackRate = this.rate = req.rate;
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;

    let lastChar = -1;
    const tick = () => {
      const t = audio.currentTime;
      let ch = -1;
      for (const s of clip.charStarts) {
        if (s.time <= t) ch = s.index;
        else break;
      }
      if (ch !== lastChar && ch >= 0) {
        lastChar = ch;
        onChar(ch);
      }
      this.raf = requestAnimationFrame(tick);
    };

    audio.onended = () => this.settle("ended");
    audio.onerror = () => this.settle("ended");
    try {
      await audio.play();
      onChar(0);
    } catch {
      this.settle("stopped");
    }
    this.raf = requestAnimationFrame(tick);
    return outcome;
  }

  private settle(o: SpeakOutcome) {
    cancelAnimationFrame(this.raf);
    const f = this.finish;
    this.finish = null;
    f?.(o);
  }

  stop(): void {
    this.audio.pause();
    this.audio.onended = null;
    this.audio.onerror = null;
    this.settle("stopped");
  }

  pause(): void {
    this.audio.pause();
  }

  resume(): void {
    void this.audio.play().catch(() => {});
  }

  setRate(rate: number): void {
    this.rate = rate;
    this.audio.playbackRate = rate;
  }

  dispose(): void {
    this.stop();
    for (const p of this.cache.values()) p.then((c) => URL.revokeObjectURL(c.url)).catch(() => {});
    this.cache.clear();
    this.order = [];
  }
}

export function createSpeaker(voiceKey: string): Speaker {
  if (voiceKey.startsWith("elevenlabs:")) return new ElevenLabsSpeaker(voiceKey.slice("elevenlabs:".length));
  return new BrowserSpeaker(voiceKey);
}
