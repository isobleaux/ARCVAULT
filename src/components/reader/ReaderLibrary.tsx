"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, FileUp, Headphones, Loader2, Trash2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import { extractDocument } from "@/modules/reader/pdf-extract";
import { deleteBook, getBook, hashFile, listBooks, saveBook } from "@/modules/reader/library-store";
import type { BookRecord } from "@/modules/reader/types";
import { formatListenTime } from "./format";

const MAX_FILE_BYTES = 200 * 1024 * 1024;

function titleFromFileName(name: string): string {
  return name
    .replace(/\.pdf$/i, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function ReaderLibrary() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [books, setBooks] = useState<BookRecord[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [importing, setImporting] = useState<{ name: string; done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBooks(await listBooks());
    } catch {
      setBooks([]);
      setError("Your browser blocked local storage, so books can't be saved between visits.");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const importFile = useCallback(
    async (file: File) => {
      setError(null);
      if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) {
        setError("That file isn't a PDF. Choose a .pdf document or book.");
        return;
      }
      if (file.size > MAX_FILE_BYTES) {
        setError("That PDF is larger than 200 MB.");
        return;
      }
      setImporting({ name: file.name, done: 0, total: 0 });
      try {
        const data = await file.arrayBuffer();
        const id = await hashFile(data);
        const existing = await getBook(id);
        if (existing) {
          router.push(`/book/${id}`);
          return;
        }
        const { title, doc } = await extractDocument(data, (done, total) =>
          setImporting({ name: file.name, done, total }),
        );
        if (doc.sentences.length === 0) {
          setError(
            doc.looksScanned
              ? "This PDF is made of scanned images, so there's no text to read aloud. Try a PDF with selectable text."
              : "No readable text was found in this PDF.",
          );
          return;
        }
        const now = Date.now();
        const book: BookRecord = {
          id,
          title: title && !/^untitled|microsoft word/i.test(title) ? title : titleFromFileName(file.name),
          fileName: file.name,
          fileSize: file.size,
          addedAt: now,
          lastOpenedAt: now,
          doc,
          position: 0,
        };
        await saveBook(book, data);
        router.push(`/book/${id}`);
      } catch (e) {
        console.error(e);
        setError(
          e instanceof Error && /password/i.test(e.message)
            ? "This PDF is password-protected. Remove the password and try again."
            : "Something went wrong reading that PDF.",
        );
      } finally {
        setImporting(null);
      }
    },
    [router],
  );

  const onFiles = (files: FileList | null) => {
    const file = files?.[0];
    if (file) void importFile(file);
  };

  const remove = async (id: string) => {
    await deleteBook(id);
    void refresh();
  };

  return (
    <div className="min-h-screen bg-neutral-950">
      <main className="mx-auto max-w-5xl px-4 pb-10 pt-[calc(2.5rem+env(safe-area-inset-top))] sm:px-6 sm:pb-14 sm:pt-[calc(3.5rem+env(safe-area-inset-top))]">
        <div className="mb-8">
          <h1 className="flex items-center gap-3 text-3xl font-bold text-white">
            <Headphones className="h-8 w-8 text-amber-500" />
            Listen
          </h1>
          <p className="mt-2 text-neutral-400">
            Turn any PDF into an audiobook. Import a document or book and it&apos;s read back to you with natural
            pauses, following along page by page.
          </p>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => !importing && inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            onFiles(e.dataTransfer.files);
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors",
            dragging ? "border-amber-500 bg-amber-500/5" : "border-neutral-700 hover:border-neutral-500 bg-neutral-900/40",
          )}
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              onFiles(e.target.files);
              e.target.value = "";
            }}
          />
          {importing ? (
            <>
              <Loader2 className="mb-4 h-10 w-10 animate-spin text-amber-500" />
              <p className="font-medium text-white">Preparing {importing.name}</p>
              <p className="mt-1 text-sm text-neutral-400">
                {importing.total
                  ? `Reading page ${importing.done} of ${importing.total}…`
                  : "Opening the PDF…"}
              </p>
              {importing.total > 0 && (
                <div className="mt-4 h-1.5 w-64 overflow-hidden rounded-full bg-neutral-800">
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${(importing.done / importing.total) * 100}%` }}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <FileUp className="mb-4 h-10 w-10 text-amber-500" />
              <p className="font-medium text-white">Drop a PDF here, or click to choose one</p>
              <p className="mt-1 text-sm text-neutral-400">Books, articles, papers. Up to 200 MB.</p>
            </>
          )}
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <section className="mt-12">
          <h2 className="mb-4 text-lg font-semibold text-white">Your library</h2>
          {books === null ? (
            <p className="text-sm text-neutral-500">Loading…</p>
          ) : books.length === 0 ? (
            <p className="text-sm text-neutral-500">
              Nothing here yet. Imported books stay in this browser, with your place saved.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {books.map((b) => {
                const total = b.doc.sentences.length;
                const pct = total ? Math.round((b.position / Math.max(1, total - 1)) * 100) : 0;
                const current = b.doc.sentences[b.position];
                const wordsLeft = Math.round(b.doc.wordCount * (1 - pct / 100));
                return (
                  <li
                    key={b.id}
                    className="group relative rounded-xl border border-neutral-800 bg-neutral-900/50 p-4 transition-colors hover:border-neutral-700"
                  >
                    <Link href={`/book/${b.id}`} className="flex gap-4">
                      <div className="flex h-16 w-12 shrink-0 items-center justify-center rounded-md bg-gradient-to-br from-amber-500/30 to-amber-700/10 ring-1 ring-amber-500/20">
                        <BookOpen className="h-5 w-5 text-amber-400" />
                      </div>
                      <div className="min-w-0 flex-1 pr-8">
                        <p className="truncate font-medium text-white">{b.title}</p>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          {b.doc.pageCount} pages · {pct > 0 ? `page ${current?.page ?? 1} · ` : ""}
                          {formatListenTime(wordsLeft, 1)} left
                        </p>
                        <div className="mt-3 h-1 overflow-hidden rounded-full bg-neutral-800">
                          <div className="h-full bg-amber-500" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </Link>
                    <button
                      aria-label={`Remove ${b.title}`}
                      title="Remove from library"
                      className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg text-neutral-400 opacity-60 transition-colors hover:bg-neutral-800 hover:text-white hover:opacity-100"
                      onClick={() => {
                        if (window.confirm(`Remove “${b.title}” from your library?`)) void remove(b.id);
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
