import type { PdfLine } from "./types";

/** The subset of a pdf.js TextItem we rely on. */
export interface TextItemLike {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

/**
 * Groups pdf.js text items into visual lines. Items arrive in content-stream order,
 * which keeps multi-column layouts in reading order, so we only start a new line when
 * the baseline moves or the cursor jumps backwards.
 */
export function itemsToLines(items: TextItemLike[]): PdfLine[] {
  const lines: PdfLine[] = [];
  let cur: (PdfLine & { right: number }) | null = null;

  const flush = () => {
    if (cur && cur.text.trim()) {
      lines.push({
        text: cur.text.replace(/\s+/g, " ").trim(),
        x: cur.x,
        y: cur.y,
        height: cur.height,
        width: cur.right - cur.x,
      });
    }
    cur = null;
  };

  for (const item of items) {
    const str = item.str.normalize("NFKC");
    const [a, b, c, d, x, y] = item.transform;
    const size = item.height || Math.hypot(c, d) || Math.hypot(a, b) || 10;

    if (!str.trim()) {
      if (cur) cur.text += " ";
      if (item.hasEOL) flush();
      continue;
    }

    if (cur) {
      const sameBaseline = Math.abs(cur.y - y) < Math.max(cur.height, size) * 0.5;
      const movedBack = x < cur.right - Math.max(cur.height, size) * 2;
      if (!sameBaseline || movedBack) flush();
    }

    if (!cur) {
      cur = { text: str, x, y, height: size, width: item.width, right: x + item.width };
    } else {
      const gap = x - cur.right;
      const needsSpace = gap > size * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(str);
      cur.text += (needsSpace ? " " : "") + str;
      cur.right = Math.max(cur.right, x + item.width);
      // Superscripts (footnote markers) are smaller; keep the body size for the line.
      cur.height = Math.max(cur.height, size);
    }
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}
