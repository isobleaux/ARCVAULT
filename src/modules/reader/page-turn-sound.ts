"use client";

let ctx: AudioContext | null = null;

function audioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  return ctx;
}

/** Call from a click handler so browsers allow audio later on. */
export function unlockAudio(): void {
  const c = audioContext();
  if (c && c.state === "suspended") void c.resume();
}

/**
 * A soft paper "swish": band-passed noise whose centre frequency sweeps upward,
 * synthesised on the fly so no audio file is needed. Resolves when finished.
 */
export function playPageTurn(volume = 0.35): Promise<void> {
  const c = audioContext();
  if (!c) return Promise.resolve();
  if (c.state === "suspended") void c.resume();

  const duration = 0.42;
  const now = c.currentTime;
  const buffer = c.createBuffer(1, Math.floor(c.sampleRate * duration), c.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    // Slightly crackly noise reads more like paper than pure white noise.
    data[i] = (Math.random() * 2 - 1) * (Math.random() < 0.08 ? 1 : 0.45);
  }

  const src = c.createBufferSource();
  src.buffer = buffer;

  const band = c.createBiquadFilter();
  band.type = "bandpass";
  band.Q.value = 0.9;
  band.frequency.setValueAtTime(900, now);
  band.frequency.exponentialRampToValueAtTime(4200, now + duration * 0.8);

  const high = c.createBiquadFilter();
  high.type = "highpass";
  high.frequency.value = 400;

  const gain = c.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.06);
  gain.gain.exponentialRampToValueAtTime(volume * 0.5, now + 0.2);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  src.connect(band).connect(high).connect(gain).connect(c.destination);
  src.start(now);
  src.stop(now + duration);
  return new Promise((resolve) => {
    src.onended = () => resolve();
  });
}
