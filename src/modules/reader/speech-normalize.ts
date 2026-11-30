/**
 * Turns display text into text a speech engine reads naturally.
 * Pure functions — no browser APIs — so they can be unit-tested in Node.
 */

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

export function romanToNumber(roman: string): number | null {
  const s = roman.toUpperCase();
  if (!/^[IVXLCDM]+$/.test(s)) return null;
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const cur = ROMAN[s[i]];
    const next = ROMAN[s[i + 1]] ?? 0;
    total += cur < next ? -cur : cur;
  }
  // Reject malformed numerals such as "IIII" or "VX" by round-tripping.
  return numberToRoman(total) === s ? total : null;
}

function numberToRoman(n: number): string {
  const table: [number, string][] = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"],
    [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"],
  ];
  let out = "";
  for (const [v, sym] of table) {
    while (n >= v) {
      out += sym;
      n -= v;
    }
  }
  return out;
}

const ABBREVIATIONS: [RegExp, string][] = [
  [/\be\.\s?g\.(?=\s|,|$)/gi, "for example"],
  [/\bi\.\s?e\.(?=\s|,|$)/gi, "that is"],
  [/\betc\./gi, "et cetera"],
  [/\bvs\.(?=\s)/gi, "versus"],
  [/\bcf\.(?=\s)/gi, "compare"],
  [/\bapprox\.(?=\s)/gi, "approximately"],
  [/\bviz\.(?=\s)/gi, "namely"],
  [/\bet al\./gi, "and others"],
  [/\bpp\.\s?(?=\d)/gi, "pages "],
  [/\bp\.\s?(?=\d)/g, "page "],
  [/\bch\.\s?(?=\d)/gi, "chapter "],
  [/\bvol\.\s?(?=\d)/gi, "volume "],
  [/\bno\.\s?(?=\d)/gi, "number "],
  [/\bfig\.\s?(?=\d)/gi, "figure "],
];

const SECTION_WORDS = "chapter|part|book|section|volume|act|scene|appendix";

/** True when the text is mostly upper-case letters (a shouted heading). */
function isMostlyUpperCase(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length < 4) return false;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return upper / letters.length > 0.7;
}

function toTitleCase(text: string): string {
  return text.toLowerCase().replace(/(^|[\s"“'‘(\-])([a-z])/g, (_, pre, ch) => pre + ch.toUpperCase());
}

export function normalizeForSpeech(input: string): string {
  let t = input;

  // Citations like [12] or [3, 4–6] and footnote digits glued to punctuation ("end.12 ").
  t = t.replace(/\[\d+(?:\s*[,–\-]\s*\d+)*\]/g, "");
  t = t.replace(/([.,;:!?”"’)])\d{1,3}(?=\s|$)/g, "$1");

  // Links read as noise.
  t = t.replace(/\bhttps?:\/\/\S+/gi, "link");
  t = t.replace(/\bwww\.\S+/gi, "link");

  // Shouted headings: read as normal words, not letter-by-letter.
  if (isMostlyUpperCase(t)) t = toTitleCase(t);

  // "Chapter IV" -> "Chapter 4" (engines often read the letters).
  t = t.replace(new RegExp(`\\b(${SECTION_WORDS})\\s+([IVXLCDM]+)\\b`, "gi"), (m, word, roman) => {
    const n = romanToNumber(roman);
    return n ? `${word} ${n}` : m;
  });

  for (const [re, rep] of ABBREVIATIONS) t = t.replace(re, rep);

  // Numeric ranges: 1914–1918 -> 1914 to 1918.
  t = t.replace(/(\d)\s*[–—]\s*(\d)/g, "$1 to $2");
  // Dashes between words act as a spoken comma.
  t = t.replace(/\s*(?:—|–|--)\s*/g, ", ");
  t = t.replace(/\s+-\s+/g, ", ");

  t = t.replace(/\s&\s/g, " and ");
  t = t.replace(/\.{3,}|…/g, "…");

  // Decorative characters that some engines pronounce.
  t = t.replace(/[•▪◦●■□*#_~|<>{}\\^]/g, " ");

  // Tidy whitespace and stray punctuation created above.
  t = t.replace(/\s+/g, " ");
  t = t.replace(/\s+([,.;:!?…])/g, "$1");
  t = t.replace(/,\s*,/g, ",");
  t = t.replace(/^[,;:\s]+/, "");
  return t.trim();
}
