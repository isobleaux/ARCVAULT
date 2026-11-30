/** Typical narration pace at 1x, in words per minute. */
export const WORDS_PER_MINUTE = 165;

export function formatListenTime(words: number, rate: number): string {
  const minutes = Math.max(0, Math.round(words / (WORDS_PER_MINUTE * rate)));
  if (minutes < 1) return "< 1 min";
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}
