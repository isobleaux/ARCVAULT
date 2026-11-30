/** A single visual line of text reconstructed from a PDF page. */
export interface PdfLine {
  text: string;
  /** Left edge, in PDF user-space units. */
  x: number;
  /** Baseline y (PDF coordinates grow upward). */
  y: number;
  /** Approximate font size of the line. */
  height: number;
  /** Rendered width of the line. */
  width: number;
}

export interface PdfPageLines {
  pageNumber: number; // 1-based
  lines: PdfLine[];
}

export interface OutlineEntry {
  title: string;
  page: number; // 1-based
  depth: number;
}

export type ParagraphKind = "body" | "heading";

/** The smallest unit the narrator speaks: a sentence or a clause of a long sentence. */
export interface Sentence {
  id: number;
  /** Text exactly as shown on screen. */
  text: string;
  /** Text rewritten for a speech engine (abbreviations expanded, noise removed). */
  speech: string;
  /** Page the sentence starts on (1-based). */
  page: number;
  paragraph: number;
  kind: ParagraphKind;
  /** Silence to leave after this unit, in ms at 1x speed. */
  pauseAfterMs: number;
  /** Set when the next unit begins on a later page: the page being turned to. */
  pageTurnTo?: number;
  /** First unit of a chapter-like heading. */
  isChapter?: boolean;
}

export interface Paragraph {
  id: number;
  kind: ParagraphKind;
  sentenceIds: number[];
}

export interface ProcessedDocument {
  pageCount: number;
  paragraphs: Paragraph[];
  sentences: Sentence[];
  wordCount: number;
  outline: OutlineEntry[];
  /** True when most pages had no extractable text (likely a scanned book). */
  looksScanned: boolean;
}

export interface BookRecord {
  id: string;
  title: string;
  fileName: string;
  fileSize: number;
  addedAt: number;
  lastOpenedAt: number;
  doc: ProcessedDocument;
  /** Index of the sentence to resume from. */
  position: number;
}
