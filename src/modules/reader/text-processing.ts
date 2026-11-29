/**
 * Turns raw PDF lines into a narration plan: paragraphs, sentences, pauses and page turns.
 * Pure functions — no browser APIs — so they run in Node tests as well as the browser.
 */
import { normalizeForSpeech } from "./speech-normalize";
import type {
  OutlineEntry,
  Paragraph,
  ParagraphKind,
  PdfLine,
  PdfPageLines,
  ProcessedDocument,
  Sentence,
} from "./types";

// ─── helpers ────────────────────────────────────────────────

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const TERMINAL = /[.!?…]["”’')\]]*$/;
const CLAUSE_END = /[,;:]["”’')\]]*$/;

function endsSentence(text: string): boolean {
  return TERMINAL.test(text.trim());
}

function startsLowercase(text: string): boolean {
  return /^["“‘'(]*[a-z]/.test(text.trim());
}

const PAGE_NUMBER_LINE =
  /^(?:page\s*)?(?:\d{1,4}|[ivxlcdm]{1,7})(?:\s*(?:of|\/)\s*\d{1,4})?$/i;

const CHAPTER_HEADING =
  /^(?:chapter|part|book|prologue|epilogue|introduction|preface|foreword|afterword|appendix|act)\b/i;

// ─── 1. clean pages: drop running headers, footers and page numbers ─────────

function headerKey(text: string): string {
  return text.toLowerCase().replace(/\d+/g, "#").replace(/\s+/g, " ").trim();
}

export function stripRunningHeadersAndFooters(pages: PdfPageLines[]): PdfPageLines[] {
  const allHeights = pages.flatMap((p) => p.lines.map((l) => l.height));
  const bodyHeight = median(allHeights) || 10;
  const EDGE = 2; // how many lines at the top/bottom of a page to consider

  const isEdge = (page: PdfPageLines, idx: number) =>
    idx < EDGE || idx >= page.lines.length - EDGE;

  const exactCounts = new Map<string, number>();
  const fuzzyCounts = new Map<string, number>();
  for (const page of pages) {
    const seenExact = new Set<string>();
    const seenFuzzy = new Set<string>();
    page.lines.forEach((line, idx) => {
      if (!isEdge(page, idx)) return;
      const exact = line.text.trim().toLowerCase();
      const fuzzy = headerKey(line.text);
      if (!seenExact.has(exact)) {
        seenExact.add(exact);
        exactCounts.set(exact, (exactCounts.get(exact) ?? 0) + 1);
      }
      if (!seenFuzzy.has(fuzzy)) {
        seenFuzzy.add(fuzzy);
        fuzzyCounts.set(fuzzy, (fuzzyCounts.get(fuzzy) ?? 0) + 1);
      }
    });
  }

  const fuzzyThreshold = Math.max(3, Math.ceil(pages.length * 0.3));

  return pages.map((page) => {
    const gaps: number[] = [];
    for (let i = 1; i < page.lines.length; i++) {
      const g = page.lines[i - 1].y - page.lines[i].y;
      if (g > 0 && g < bodyHeight * 3) gaps.push(g);
    }
    const lineGap = median(gaps) || bodyHeight * 1.2;
    // Headers and footers sit apart from the text block; body lines have close neighbours.
    const isolated = (line: PdfLine) =>
      !page.lines.some((o) => {
        if (o === line) return false;
        const d = Math.abs(o.y - line.y);
        return d > bodyHeight * 0.3 && d < lineGap * 1.3;
      });
    return {
    pageNumber: page.pageNumber,
    lines: page.lines.filter((line, idx) => {
      if (!isEdge(page, idx)) return true;
      const text = line.text.trim();
      if (PAGE_NUMBER_LINE.test(text)) return false;
      if (!isolated(line)) return true;
      // Big type at the top of a page is a chapter title, not a running header.
      if (line.height > bodyHeight * 1.08) return true;
      if (text.length > 90) return true;
      const repeats = exactCounts.get(text.toLowerCase()) ?? 0;
      if (repeats >= 3) return false;
      // Small type repeated at the page edge is almost always a running header.
      if (repeats >= 2 && line.height < bodyHeight * 0.92) return false;
      if ((fuzzyCounts.get(headerKey(text)) ?? 0) >= fuzzyThreshold) return false;
      return true;
    }),
    };
  });
}

// ─── 2. lines -> paragraphs (per page) ──────────────────────

interface RawParagraph {
  kind: ParagraphKind;
  text: string;
  page: number;
  /** Character offsets inside `text` where a later page begins. */
  pageBreaks: { offset: number; page: number }[];
  chapter: boolean;
}

function joinLine(prev: string, next: string): string {
  const p = prev.replace(/­$/, "-");
  // De-hyphenate words broken across lines: "narra-" + "tion" -> "narration".
  if (/[A-Za-z]-$/.test(p) && !/--$/.test(p) && /^[a-z]/.test(next)) {
    return p.slice(0, -1) + next;
  }
  return `${p} ${next}`;
}

function linesToParagraphs(
  page: PdfPageLines,
  bodyHeight: number,
  typicalWidth: number,
): RawParagraph[] {
  const lines = page.lines.filter((l) => l.text.trim().length > 0);
  if (lines.length === 0) return [];

  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const g = lines[i - 1].y - lines[i].y;
    if (g > 0 && g < bodyHeight * 3) gaps.push(g);
  }
  const lineGap = median(gaps) || bodyHeight * 1.2;
  const leftMargin = median(lines.filter((l) => Math.abs(l.height - bodyHeight) < 1.5).map((l) => l.x)) ||
    Math.min(...lines.map((l) => l.x));

  const isHeadingLine = (l: PdfLine) => l.height > bodyHeight * 1.15;

  const paragraphs: RawParagraph[] = [];
  let current: RawParagraph | null = null;
  let prevLine: PdfLine | null = null;

  for (const line of lines) {
    const text = line.text.replace(/\s+/g, " ").trim();
    const heading = isHeadingLine(line);
    let startNew = current === null;

    if (current && prevLine) {
      const gap = prevLine.y - line.y;
      const prevText = prevLine.text.trim();
      const kindChanged = (current.kind === "heading") !== heading;
      const bigGap = gap > lineGap * 1.45 || gap < -bodyHeight; // < 0: jumped to a new column
      const indented = line.x - leftMargin > bodyHeight * 0.8 && line.x - leftMargin < typicalWidth * 0.4;
      const prevShort = prevLine.width < typicalWidth * 0.8;
      if (kindChanged || bigGap) startNew = true;
      else if (current.kind === "body" && endsSentence(prevText) && (indented || prevShort)) startNew = true;
    }

    if (startNew || !current) {
      current = {
        kind: heading ? "heading" : "body",
        text,
        page: page.pageNumber,
        pageBreaks: [],
        chapter: false,
      };
      paragraphs.push(current);
    } else {
      current.text = joinLine(current.text, text);
    }
    prevLine = line;
  }

  // Short, unpunctuated, all-caps or chapter-style lines standing alone read as headings too.
  for (const p of paragraphs) {
    const t = p.text.trim();
    if (p.kind === "body" && t.length < 70 && !/[.,;:!?]$/.test(t)) {
      const letters = t.replace(/[^A-Za-z]/g, "");
      const allCaps = letters.length >= 3 && letters === letters.toUpperCase();
      if (allCaps || CHAPTER_HEADING.test(t)) p.kind = "heading";
    }
    if (p.kind === "heading" && (CHAPTER_HEADING.test(p.text.trim()) || p.text.length < 80)) {
      p.chapter = CHAPTER_HEADING.test(p.text.trim());
    }
  }
  return paragraphs;
}

// ─── 3. stitch paragraphs that continue onto the next page ──

function stitchAcrossPages(perPage: RawParagraph[][]): RawParagraph[] {
  const out: RawParagraph[] = [];
  for (const pageParas of perPage) {
    pageParas.forEach((para, idx) => {
      const last = out[out.length - 1];
      const continues =
        idx === 0 &&
        last &&
        last.kind === "body" &&
        para.kind === "body" &&
        (!endsSentence(last.text) || startsLowercase(para.text));
      if (continues) {
        const joined = joinLine(last.text, para.text);
        // The offset in the joined string where the new page's text begins.
        const offset = joined.length - para.text.length;
        last.text = joined;
        last.pageBreaks.push({ offset: Math.max(0, offset), page: para.page });
      } else {
        out.push({ ...para, pageBreaks: [...para.pageBreaks] });
      }
    });
  }
  return out;
}

// ─── 4. sentences ───────────────────────────────────────────

const NON_TERMINAL_ABBREV =
  /(?:\b(?:Mr|Mrs|Ms|Mx|Dr|Prof|Sr|Jr|St|Mt|Ft|Capt|Col|Gen|Lt|Sgt|Rev|Gov|Sen|Rep|Hon|Messrs|vs|etc|e\.g|i\.e|cf|al|approx|Inc|Ltd|Co|Corp|No|Vol|pp|p|ch|fig|Fig|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.|\b[A-Z]\.)\s*$/;

interface Span {
  start: number;
  end: number;
}

const segmenter: Intl.Segmenter | null =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("en", { granularity: "sentence" })
    : null;

function rawSentenceSpans(text: string): Span[] {
  const spans: Span[] = [];
  if (segmenter) {
    for (const seg of segmenter.segment(text)) {
      spans.push({ start: seg.index, end: seg.index + seg.segment.length });
    }
  } else {
    const re = /[^.!?…]+(?:[.!?…]+["”’')\]]*|$)\s*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) && m[0].length) spans.push({ start: m.index, end: m.index + m[0].length });
  }
  return spans;
}

/** Sentence spans with abbreviation and initial fixes ("Dr. Watson", "J. R. R. Tolkien"). */
export function sentenceSpans(text: string): Span[] {
  const spans = rawSentenceSpans(text);
  const merged: Span[] = [];
  for (const span of spans) {
    const prev = merged[merged.length - 1];
    if (prev) {
      const prevText = text.slice(prev.start, prev.end);
      const thisText = text.slice(span.start, span.end).trim();
      const abbrev = NON_TERMINAL_ABBREV.test(prevText.trimEnd());
      const lowerNext = /^[a-z]/.test(thisText);
      const tiny = thisText.replace(/[^A-Za-z0-9]/g, "").length === 0;
      if (abbrev || lowerNext || tiny) {
        prev.end = span.end;
        continue;
      }
    }
    merged.push({ ...span });
  }
  return merged;
}

const MAX_UNIT = 260;

/** Split very long sentences at natural clause boundaries so engines don't stall. */
function splitLong(text: string, span: Span): Span[] {
  const len = span.end - span.start;
  if (len <= MAX_UNIT) return [span];
  const piece = text.slice(span.start, span.end);
  const target = len / Math.ceil(len / MAX_UNIT);
  const candidates: { idx: number; score: number }[] = [];
  const re = /([;:])\s|(\s[—–]\s?|—)|(,)\s/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(piece))) {
    const idx = m.index + m[0].length;
    const weight = m[1] ? 0 : m[2] ? 20 : 40; // prefer ; : then dashes then commas
    candidates.push({ idx, score: Math.abs(idx - target) + weight });
  }
  const viable = candidates.filter((c) => c.idx > 60 && len - c.idx > 40);
  if (viable.length === 0) return [span];
  viable.sort((a, b) => a.score - b.score);
  const cut = span.start + viable[0].idx;
  return [...splitLong(text, { start: span.start, end: cut }), ...splitLong(text, { start: cut, end: span.end })];
}

// ─── 5. pauses ──────────────────────────────────────────────

export const PAUSES = {
  clause: 120,
  sentence: 260,
  question: 320,
  ellipsis: 520,
  paragraph: 420, // added on top of the sentence pause
  heading: 950,
  chapter: 1500,
};

function pauseFor(text: string): number {
  const t = text.trim();
  if (/(…|\.{3})["”’')\]]*$/.test(t)) return PAUSES.ellipsis;
  if (/[?!]["”’')\]]*$/.test(t)) return PAUSES.question;
  if (/[.]["”’')\]]*$/.test(t)) return PAUSES.sentence;
  if (CLAUSE_END.test(t) || /[—–]$/.test(t)) return PAUSES.clause;
  return PAUSES.clause;
}

// ─── 6. putting it together ─────────────────────────────────

export function buildDocument(
  rawPages: PdfPageLines[],
  outline: OutlineEntry[] = [],
): ProcessedDocument {
  const nonEmptyPages = rawPages.filter((p) => p.lines.some((l) => l.text.trim().length > 0)).length;
  const pages = stripRunningHeadersAndFooters(rawPages);

  const allBody = pages.flatMap((p) => p.lines);
  const bodyHeight = median(allBody.map((l) => l.height)) || 10;
  const typicalWidth =
    median(allBody.filter((l) => Math.abs(l.height - bodyHeight) < 1.5).map((l) => l.width)) || 400;

  const perPage = pages.map((p) => linesToParagraphs(p, bodyHeight, typicalWidth));
  const rawParas = stitchAcrossPages(perPage);

  const sentences: Sentence[] = [];
  const paragraphs: Paragraph[] = [];
  let wordCount = 0;

  for (const raw of rawParas) {
    const text = raw.text.trim();
    if (!text) continue;
    const paragraph: Paragraph = { id: paragraphs.length, kind: raw.kind, sentenceIds: [] };

    const spans =
      raw.kind === "heading"
        ? [{ start: 0, end: raw.text.length }]
        : sentenceSpans(raw.text).flatMap((s) => splitLong(raw.text, s));

    for (const span of spans) {
      const display = raw.text.slice(span.start, span.end).trim();
      if (!display) continue;
      const speech = normalizeForSpeech(display);
      if (!speech || !/[A-Za-z0-9]/.test(speech)) continue;

      let page = raw.page;
      for (const br of raw.pageBreaks) if (span.start >= br.offset) page = br.page;

      const sentence: Sentence = {
        id: sentences.length,
        text: display,
        speech,
        page,
        paragraph: paragraph.id,
        kind: raw.kind,
        pauseAfterMs: raw.kind === "heading" ? PAUSES.heading : pauseFor(display),
      };
      if (raw.kind === "heading" && raw.chapter) {
        sentence.isChapter = true;
        sentence.pauseAfterMs = PAUSES.chapter;
      }
      sentences.push(sentence);
      paragraph.sentenceIds.push(sentence.id);
      wordCount += display.split(/\s+/).filter(Boolean).length;
    }

    if (paragraph.sentenceIds.length) {
      const lastId = paragraph.sentenceIds[paragraph.sentenceIds.length - 1];
      if (raw.kind === "body") sentences[lastId].pauseAfterMs += PAUSES.paragraph;
      paragraphs.push(paragraph);
    }
  }

  // A heading followed directly by another heading ("CHAPTER 3" / "The Storm") shouldn't
  // leave a long gap between the two lines.
  for (let i = 0; i < sentences.length - 1; i++) {
    if (sentences[i].kind === "heading" && sentences[i + 1].kind === "heading") {
      sentences[i].pauseAfterMs = 450;
      if (sentences[i].isChapter) sentences[i + 1].isChapter = true;
    }
  }

  for (let i = 0; i < sentences.length - 1; i++) {
    if (sentences[i + 1].page > sentences[i].page) sentences[i].pageTurnTo = sentences[i + 1].page;
  }

  return {
    pageCount: rawPages.length,
    paragraphs,
    sentences,
    wordCount,
    outline,
    looksScanned: rawPages.length > 0 && nonEmptyPages / rawPages.length < 0.3,
  };
}
