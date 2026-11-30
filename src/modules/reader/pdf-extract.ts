"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { itemsToLines, type TextItemLike } from "./pdf-lines";
import { buildDocument } from "./text-processing";
import type { OutlineEntry, PdfPageLines, ProcessedDocument } from "./types";

type PdfJs = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
let pdfjsPromise: Promise<PdfJs> | null = null;

/** Lazily loads pdf.js (browser only) and wires up its worker. */
export function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
      pdfjs.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      return pdfjs;
    });
  }
  return pdfjsPromise;
}

export async function openPdf(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const pdfjs = await loadPdfJs();
  // pdf.js transfers the buffer to its worker, so hand it a copy.
  return pdfjs.getDocument({ data: new Uint8Array(data.slice(0)) }).promise;
}

async function readOutline(pdf: PDFDocumentProxy): Promise<OutlineEntry[]> {
  try {
    const outline = await pdf.getOutline();
    if (!outline) return [];
    const entries: OutlineEntry[] = [];
    const walk = async (items: typeof outline, depth: number) => {
      for (const item of items) {
        try {
          const dest = typeof item.dest === "string" ? await pdf.getDestination(item.dest) : item.dest;
          if (dest && dest[0]) {
            const index = await pdf.getPageIndex(dest[0]);
            entries.push({ title: item.title.trim(), page: index + 1, depth });
          }
        } catch {
          /* unresolved destination: skip the entry */
        }
        if (item.items?.length && depth < 2) await walk(item.items, depth + 1);
      }
    };
    await walk(outline, 0);
    return entries;
  } catch {
    return [];
  }
}

export interface ExtractResult {
  title: string | null;
  doc: ProcessedDocument;
}

export async function extractDocument(
  data: ArrayBuffer,
  onProgress?: (done: number, total: number) => void,
): Promise<ExtractResult> {
  const pdf = await openPdf(data);
  try {
    const pages: PdfPageLines[] = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const items = content.items.filter((it): it is TextItemLike & typeof it => "str" in it);
      pages.push({ pageNumber: i, lines: itemsToLines(items as TextItemLike[]) });
      page.cleanup();
      onProgress?.(i, pdf.numPages);
    }
    const outline = await readOutline(pdf);
    let title: string | null = null;
    try {
      const meta = await pdf.getMetadata();
      const t = (meta.info as Record<string, unknown> | undefined)?.Title;
      if (typeof t === "string" && t.trim().length > 1) title = t.trim();
    } catch {
      /* no metadata */
    }
    return { title, doc: buildDocument(pages, outline) };
  } finally {
    await pdf.destroy();
  }
}
