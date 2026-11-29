"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { Loader2 } from "lucide-react";
import { openPdf } from "@/modules/reader/pdf-extract";
import { getBookFile } from "@/modules/reader/library-store";

/** Renders the original PDF page so listeners can see exactly where they are. */
export function PdfPageView({ bookId, page }: { bookId: string; page: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const [turning, setTurning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    (async () => {
      const data = await getBookFile(bookId);
      if (!data) {
        if (!cancelled) setState("missing");
        return;
      }
      doc = await openPdf(data);
      if (cancelled) {
        void doc.destroy();
        return;
      }
      setPdf(doc);
    })().catch(() => !cancelled && setState("missing"));
    return () => {
      cancelled = true;
      void doc?.destroy();
    };
  }, [bookId]);

  useEffect(() => {
    if (!pdf || !canvasRef.current || !wrapRef.current) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    (async () => {
      const p = await pdf.getPage(Math.min(Math.max(1, page), pdf.numPages));
      if (cancelled) return;
      setTurning(true);
      const cssWidth = wrapRef.current!.clientWidth;
      const base = p.getViewport({ scale: 1 });
      const dpr = window.devicePixelRatio || 1;
      const viewport = p.getViewport({ scale: (cssWidth / base.width) * dpr });
      const canvas = canvasRef.current!;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${viewport.height / dpr}px`;
      task = p.render({ canvasContext: canvas.getContext("2d")!, viewport });
      await task.promise;
      if (!cancelled) {
        setState("ready");
        setTurning(false);
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, page]);

  return (
    <div ref={wrapRef} className="relative w-full">
      {state === "missing" ? (
        <p className="p-6 text-sm text-neutral-500">The original PDF isn&apos;t available in this browser.</p>
      ) : (
        <>
          <canvas
            ref={canvasRef}
            className={`rounded-md bg-white shadow-2xl transition-opacity duration-300 ${turning ? "opacity-60" : "opacity-100"}`}
          />
          {state === "loading" && (
            <div className="absolute inset-0 flex min-h-64 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-neutral-500" />
            </div>
          )}
        </>
      )}
    </div>
  );
}
