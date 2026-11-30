"use client";

import { playPageTurn, unlockAudio } from "./page-turn-sound";
import { createSpeaker, TtsRequestError, type Speaker, type SpeakRequest } from "./speakers";
import type { Sentence } from "./types";

export type PageTurnCue = "sound" | "announce" | "silent";

export interface NarrationSettings {
  voiceKey: string;
  rate: number;
  /** Multiplier on punctuation/paragraph pauses: 0 = none, 1 = natural, 2 = long. */
  pauseScale: number;
  pageTurnCue: PageTurnCue;
}

export type EngineStatus = "idle" | "loading" | "playing" | "paused";

export interface EngineState {
  status: EngineStatus;
  index: number;
  /** Index of the word being spoken inside the current sentence's display text. */
  wordIndex: number | null;
  error: string | null;
}

type Listener = (s: EngineState) => void;

function wordStarts(text: string): number[] {
  const starts: number[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) starts.push(m.index);
  return starts;
}

/** Map a character offset in the speech text to a word index in the display text. */
function charToDisplayWord(sentence: Sentence, charIndex: number): number {
  const speechWords = wordStarts(sentence.speech);
  let w = 0;
  for (let i = 0; i < speechWords.length; i++) if (speechWords[i] <= charIndex) w = i;
  const displayCount = wordStarts(sentence.text).length;
  if (speechWords.length === displayCount) return w;
  return Math.min(displayCount - 1, Math.round((w * displayCount) / Math.max(1, speechWords.length)));
}

export class NarrationEngine {
  private state: EngineState;
  private listeners = new Set<Listener>();
  private speaker: Speaker;
  private token = 0;
  /** True between the end of a sentence and the start of the next one. */
  private inGap = false;
  private natPaused = false;
  onPageTurn?: (page: number) => void;
  onVoiceFailure?: (message: string) => void;

  constructor(
    private sentences: Sentence[],
    private settings: NarrationSettings,
    startIndex = 0,
  ) {
    this.state = {
      status: "idle",
      index: Math.min(Math.max(0, startIndex), Math.max(0, sentences.length - 1)),
      wordIndex: null,
      error: null,
    };
    this.speaker = createSpeaker(settings.voiceKey);
  }

  // ─── state plumbing ──────────────────────────────────────

  // Arrow properties so they can be passed straight to React's useSyncExternalStore.
  getState = (): EngineState => this.state;

  subscribe = (fn: Listener): (() => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  private set(patch: Partial<EngineState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l(this.state);
  }

  // ─── settings ────────────────────────────────────────────

  updateSettings(next: Partial<NarrationSettings>) {
    const prev = this.settings;
    this.settings = { ...prev, ...next };
    const playing = this.state.status === "playing" || this.state.status === "loading";

    if (next.voiceKey && next.voiceKey !== prev.voiceKey) {
      this.speaker.dispose();
      this.speaker = createSpeaker(this.settings.voiceKey);
      if (playing) this.play(this.state.index);
      else if (this.state.status === "paused") this.set({ status: "idle" });
      return;
    }
    if (next.rate !== undefined && next.rate !== prev.rate) {
      if (this.speaker.canPauseNatively) this.speaker.setRate(next.rate);
      else if (playing && !this.inGap) this.play(this.state.index); // browser voices need a restart
    }
  }

  // ─── transport ───────────────────────────────────────────

  play(from?: number) {
    unlockAudio();
    this.speaker.unlock();
    if (from === undefined && this.state.status === "paused" && this.natPaused) {
      this.natPaused = false;
      this.speaker.resume();
      this.set({ status: "playing" });
      return;
    }
    let start = from ?? this.state.index;
    if (from === undefined && this.state.status === "paused" && this.inGap) start += 1;
    if (start >= this.sentences.length) start = 0;
    void this.runFrom(start);
  }

  pause() {
    if (this.state.status !== "playing" && this.state.status !== "loading") return;
    if (this.speaker.canPauseNatively && !this.inGap && this.state.status === "playing") {
      this.speaker.pause();
      this.natPaused = true;
    } else {
      this.token++;
      this.speaker.stop();
      this.natPaused = false;
    }
    this.set({ status: "paused" });
  }

  toggle() {
    if (this.state.status === "playing" || this.state.status === "loading") this.pause();
    else this.play();
  }

  /** Jump to a sentence; keeps playing if it was playing. */
  seek(index: number) {
    const i = Math.min(Math.max(0, index), this.sentences.length - 1);
    const wasActive = this.state.status === "playing" || this.state.status === "loading";
    if (wasActive) {
      this.play(i);
    } else {
      this.token++;
      this.speaker.stop();
      this.natPaused = false;
      this.inGap = false;
      this.set({ index: i, wordIndex: null, status: this.state.status === "paused" ? "paused" : "idle" });
    }
  }

  next() {
    this.seek(this.state.index + 1);
  }

  prev() {
    this.seek(this.state.index - 1);
  }

  stop() {
    this.token++;
    this.speaker.stop();
    this.natPaused = false;
    this.set({ status: "idle", wordIndex: null });
  }

  dispose() {
    this.token++;
    this.speaker.dispose();
    this.listeners.clear();
  }

  // ─── the narration loop ──────────────────────────────────

  private request(i: number): SpeakRequest {
    const s = this.sentences[i];
    return {
      text: s.speech,
      previousText: this.sentences[i - 1]?.speech,
      nextText: this.sentences[i + 1]?.speech,
      rate: this.settings.rate,
      cacheKey: `s${i}`,
    };
  }

  private sleep(ms: number, token: number): Promise<boolean> {
    return new Promise((resolve) => {
      if (ms <= 0) return resolve(token === this.token);
      setTimeout(() => resolve(token === this.token), ms);
    });
  }

  private async runFrom(start: number) {
    const token = ++this.token;
    this.speaker.stop();
    this.natPaused = false;
    this.inGap = false;
    this.set({ status: "loading", index: start, wordIndex: null, error: null });

    for (let i = start; i < this.sentences.length; i++) {
      if (token !== this.token) return;
      const sentence = this.sentences[i];
      this.inGap = false;
      this.set({ index: i, wordIndex: null });

      this.speaker.prefetch([1, 2, 3].map((d) => i + d).filter((j) => j < this.sentences.length).map((j) => this.request(j)));

      let outcome;
      try {
        const speaking = this.speaker.speak(this.request(i), (ch) => {
          if (token !== this.token) return;
          if (this.state.status === "loading") this.set({ status: "playing" });
          this.set({ wordIndex: charToDisplayWord(sentence, ch) });
        });
        if (this.state.status === "loading" && this.speaker.kind === "browser") this.set({ status: "playing" });
        outcome = await speaking;
      } catch (err) {
        if (token !== this.token) return;
        const message = err instanceof Error ? err.message : "The voice could not be played.";
        if (err instanceof TtsRequestError && this.speaker.kind === "elevenlabs") {
          // Fall back to the built-in voice so listening isn't interrupted.
          this.onVoiceFailure?.(message);
          return;
        }
        this.set({ status: "idle", error: message });
        return;
      }
      if (token !== this.token || outcome === "stopped") return;

      this.inGap = true;
      if (this.state.status !== "playing") this.set({ status: "playing" });
      this.set({ wordIndex: null });

      const rate = Math.max(0.5, this.settings.rate);
      const pause = (sentence.pauseAfterMs * this.settings.pauseScale) / rate;

      if (sentence.pageTurnTo && i + 1 < this.sentences.length) {
        this.onPageTurn?.(sentence.pageTurnTo);
        if (!(await this.sleep(Math.min(pause, 250), token))) return;
        if (this.settings.pageTurnCue === "sound") {
          await playPageTurn();
          if (!(await this.sleep(180 / rate, token))) return;
        } else if (this.settings.pageTurnCue === "announce") {
          const r = await this.speaker
            .speak({ text: `Page ${sentence.pageTurnTo}.`, rate: this.settings.rate }, () => {})
            .catch(() => "ended" as const);
          if (token !== this.token || r === "stopped") return;
          if (!(await this.sleep(350 / rate, token))) return;
        } else if (!(await this.sleep(Math.max(0, pause - 250), token))) return;
      } else if (!(await this.sleep(pause, token))) return;
    }

    if (token === this.token) {
      this.inGap = false;
      this.set({ status: "idle", wordIndex: null });
    }
  }
}
