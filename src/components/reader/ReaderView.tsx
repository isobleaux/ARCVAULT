"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpenText,
  ChevronsDown,
  FileText,
  ListTree,
  Loader2,
  Pause,
  Play,
  Rewind,
  FastForward,
  Settings2,
  SkipBack,
  SkipForward,
  Mic2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { NarrationEngine, type EngineState, type NarrationSettings, type PageTurnCue } from "@/modules/reader/engine";
import { getBook, updatePosition } from "@/modules/reader/library-store";
import type { BookRecord, Sentence } from "@/modules/reader/types";
import {
  browserVoiceOptions,
  fetchPremiumVoices,
  whenBrowserVoicesReady,
  type PremiumVoicesResponse,
  type VoiceOption,
} from "@/modules/reader/voices";
import { PdfPageView } from "./PdfPageView";
import { formatListenTime } from "./format";

const IDLE_STATE: EngineState = { status: "idle", index: 0, wordIndex: null, error: null };
const getIdleState = () => IDLE_STATE;
const noopSubscribe = () => () => {};

// ─── settings ───────────────────────────────────────────────

const SETTINGS_KEY = "arcvault-reader-settings";
const SPEEDS = [0.75, 1, 1.15, 1.3, 1.5, 1.75, 2, 2.5, 3];

const DEFAULT_SETTINGS: NarrationSettings = {
  voiceKey: "",
  rate: 1,
  pauseScale: 1,
  pageTurnCue: "sound",
};

function loadSettings(): NarrationSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    /* storage unavailable */
  }
  return DEFAULT_SETTINGS;
}

function saveSettings(s: NarrationSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    /* storage unavailable */
  }
}

// ─── text layout: pages → paragraph fragments → sentences ───

interface Fragment {
  key: string;
  kind: "body" | "heading";
  continued: boolean;
  sentences: Sentence[];
}
interface PageGroup {
  page: number;
  fragments: Fragment[];
}

function groupByPage(book: BookRecord): PageGroup[] {
  const groups: PageGroup[] = [];
  const byPage = new Map<number, PageGroup>();
  for (const para of book.doc.paragraphs) {
    let frag: Fragment | null = null;
    for (const id of para.sentenceIds) {
      const s = book.doc.sentences[id];
      let group = byPage.get(s.page);
      if (!group) {
        group = { page: s.page, fragments: [] };
        byPage.set(s.page, group);
        groups.push(group);
      }
      if (!frag || frag.sentences[0].page !== s.page) {
        frag = { key: `${para.id}-${s.page}`, kind: para.kind, continued: frag !== null, sentences: [] };
        group.fragments.push(frag);
      }
      frag.sentences.push(s);
    }
  }
  return groups;
}

// ─── rendering of text ──────────────────────────────────────

function WordHighlighted({ text, wordIndex }: { text: string; wordIndex: number }) {
  const parts = text.split(/(\s+)/);
  let w = -1;
  return (
    <>
      {parts.map((part, i) => {
        if (/^\s+$/.test(part) || part === "") return part;
        w++;
        return (
          <span key={i} className={w === wordIndex ? "rounded bg-amber-500/40 text-white" : undefined}>
            {part}
          </span>
        );
      })}
    </>
  );
}

const PageSection = memo(function PageSection({
  group,
  activeId,
  wordIndex,
  onSeek,
}: {
  group: PageGroup;
  activeId: number;
  wordIndex: number | null;
  onSeek: (id: number) => void;
}) {
  return (
    <section data-page={group.page} className="[content-visibility:auto] [contain-intrinsic-size:auto_900px]">
      <div className="my-8 flex items-center gap-3 text-xs uppercase tracking-wider text-neutral-600">
        <div className="h-px flex-1 bg-neutral-800" />
        Page {group.page}
        <div className="h-px flex-1 bg-neutral-800" />
      </div>
      {group.fragments.map((frag) => {
        const content = frag.sentences.map((s) => {
          const active = s.id === activeId;
          return (
            <span key={s.id}>
              <span
                data-sid={s.id}
                onClick={() => onSeek(s.id)}
                className={cn(
                  "cursor-pointer rounded-sm transition-colors duration-150 [box-decoration-break:clone]",
                  active ? "bg-amber-500/15 text-white ring-1 ring-amber-500/20" : "hover:bg-neutral-800/70",
                )}
              >
                {active && wordIndex !== null ? <WordHighlighted text={s.text} wordIndex={wordIndex} /> : s.text}
              </span>{" "}
            </span>
          );
        });
        return frag.kind === "heading" ? (
          <h2
            key={frag.key}
            className={cn(
              "mb-4 mt-10 font-serif font-semibold text-neutral-100",
              frag.sentences[0].isChapter ? "text-2xl" : "text-xl",
            )}
          >
            {content}
          </h2>
        ) : (
          <p
            key={frag.key}
            className={cn("mb-5 font-serif text-[1.15rem] leading-8 text-neutral-300", !frag.continued && "indent-6")}
          >
            {content}
          </p>
        );
      })}
    </section>
  );
});

// ─── small popover ──────────────────────────────────────────

function Popover({
  open,
  onClose,
  children,
  className,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    const t = setTimeout(() => document.addEventListener("pointerdown", onDown), 0);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div
      ref={ref}
      className={cn(
        "absolute bottom-full z-50 mb-3 max-h-[60vh] overflow-y-auto rounded-xl border border-neutral-800 bg-neutral-900 p-2 shadow-2xl",
        className,
      )}
    >
      {children}
    </div>
  );
}

// ─── main view ──────────────────────────────────────────────

type Panel = "voice" | "speed" | "settings" | null;

export function ReaderView({ bookId }: { bookId: string }) {
  const [book, setBook] = useState<BookRecord | null | "missing">(null);
  const [settings, setSettings] = useState<NarrationSettings>(loadSettings);
  const [browserVoices, setBrowserVoices] = useState<VoiceOption[]>([]);
  const [premiumVoices, setPremiumVoices] = useState<VoiceOption[]>([]);
  const [premiumStatus, setPremiumStatus] = useState<PremiumVoicesResponse | null>(null);
  const [voicesReady, setVoicesReady] = useState(false);
  const [pageTurn, setPageTurn] = useState<{ afterIndex: number; page: number } | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [showToc, setShowToc] = useState(false);
  const [showPage, setShowPage] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [followPaused, setFollowPaused] = useState(false);
  const [pageInput, setPageInput] = useState("");

  const engineRef = useRef<NarrationEngine | null>(null);
  const lastUserScroll = useRef(0);

  // Load the book.
  useEffect(() => {
    getBook(bookId)
      .then((b) => {
        if (!b) return setBook("missing");
        setBook(b);
        void updatePosition(b.id, b.position);
      })
      .catch(() => setBook("missing"));
  }, [bookId]);

  // Discover voices.
  useEffect(() => {
    let cancelled = false;
    const refresh = () => !cancelled && setBrowserVoices(browserVoiceOptions());
    whenBrowserVoicesReady().then(async () => {
      refresh();
      const premium = await fetchPremiumVoices();
      if (cancelled) return;
      setPremiumVoices(premium.options);
      setPremiumStatus(premium.status);
      setVoicesReady(true);
    });
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.addEventListener("voiceschanged", refresh);
    }
    return () => {
      cancelled = true;
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.removeEventListener("voiceschanged", refresh);
      }
    };
  }, []);

  const allVoices = useMemo(() => [...premiumVoices, ...browserVoices], [premiumVoices, browserVoices]);
  // Neural voices (when configured) sound the most human, so they win by default.
  const bestVoice = premiumVoices[0]?.key ?? browserVoices[0]?.key ?? "browser:default";

  // Use the saved voice if it's still available, otherwise the most natural one we found.
  const voiceKey = !voicesReady
    ? ""
    : settings.voiceKey && (settings.voiceKey === "browser:default" || allVoices.some((v) => v.key === settings.voiceKey))
      ? settings.voiceKey
      : bestVoice;
  const effectiveSettings = useMemo(() => ({ ...settings, voiceKey }), [settings, voiceKey]);

  // Create the narration engine once the book and a voice are ready. Later setting
  // changes are pushed into the running engine below rather than rebuilding it.
  const loadedBook = book && book !== "missing" ? book : null;
  const engineReady = Boolean(loadedBook && voiceKey);
  const engine = useMemo(
    () => (loadedBook && engineReady ? new NarrationEngine(loadedBook.doc.sentences, effectiveSettings, loadedBook.position) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [loadedBook, engineReady],
  );
  const state = useSyncExternalStore(
    engine ? engine.subscribe : noopSubscribe,
    engine ? engine.getState : getIdleState,
    getIdleState,
  );

  useEffect(() => {
    if (!engine) return;
    engineRef.current = engine;
    engine.onPageTurn = (page) => setPageTurn({ afterIndex: engine.getState().index, page });
    engine.onVoiceFailure = (message) => {
      setNotice(`${message} Continuing with a built-in voice.`);
      setSettings((s) => ({ ...s, voiceKey: browserVoiceOptions()[0]?.key ?? "browser:default" }));
    };
    return () => {
      engine.stop();
      engineRef.current = null;
    };
  }, [engine]);

  // Push setting changes into the engine and remember them.
  useEffect(() => {
    if (!effectiveSettings.voiceKey) return;
    engine?.updateSettings(effectiveSettings);
    saveSettings(effectiveSettings);
  }, [engine, effectiveSettings]);

  const sentences = loadedBook?.doc.sentences ?? [];
  const current = sentences[state.index];
  // During the page-turn cue the view shows the page being turned to.
  const displayPage = pageTurn && pageTurn.afterIndex === state.index ? pageTurn.page : (current?.page ?? 1);

  // Save the listening position.
  useEffect(() => {
    if (!loadedBook) return;
    const t = setTimeout(() => void updatePosition(loadedBook.id, state.index), 800);
    return () => clearTimeout(t);
  }, [loadedBook, state.index]);

  // Keep the spoken sentence in view, unless the listener is browsing elsewhere.
  useEffect(() => {
    const markUser = () => {
      lastUserScroll.current = Date.now();
    };
    window.addEventListener("wheel", markUser, { passive: true });
    window.addEventListener("touchmove", markUser, { passive: true });
    return () => {
      window.removeEventListener("wheel", markUser);
      window.removeEventListener("touchmove", markUser);
    };
  }, []);

  const scrollToCurrent = useCallback((force = false) => {
    const el = document.querySelector<HTMLElement>(`[data-sid="${engineRef.current?.getState().index ?? 0}"]`);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const comfortable = rect.top > 90 && rect.bottom < window.innerHeight - 200;
    if (force || !comfortable) el.scrollIntoView({ block: "center", behavior: "smooth" });
    setFollowPaused(false);
  }, []);

  useEffect(() => {
    if (!loadedBook) return;
    if (Date.now() - lastUserScroll.current < 5000) {
      setFollowPaused(true);
      return;
    }
    // Wait a frame so the highlighted sentence has rendered.
    const r = requestAnimationFrame(() => scrollToCurrent());
    return () => cancelAnimationFrame(r);
  }, [state.index, loadedBook, scrollToCurrent, showPage]);

  // Lock-screen / headphone controls.
  useEffect(() => {
    if (!loadedBook || !("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: loadedBook.title,
      artist: `Page ${displayPage} of ${loadedBook.doc.pageCount}`,
      album: "ArcVault Reader",
    });
  }, [loadedBook, displayPage]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const handlers: [MediaSessionAction, () => void][] = [
      ["play", () => engineRef.current?.play()],
      ["pause", () => engineRef.current?.pause()],
      ["previoustrack", () => engineRef.current?.prev()],
      ["nexttrack", () => engineRef.current?.next()],
      ["seekbackward", () => engineRef.current?.seek((engineRef.current?.getState().index ?? 0) - 5)],
      ["seekforward", () => engineRef.current?.seek((engineRef.current?.getState().index ?? 0) + 5)],
    ];
    for (const [a, h] of handlers) {
      try {
        ms.setActionHandler(a, h);
      } catch {
        /* unsupported action */
      }
    }
    return () => {
      for (const [a] of handlers) {
        try {
          ms.setActionHandler(a, null);
        } catch {
          /* unsupported action */
        }
      }
    };
  }, []);

  useEffect(() => {
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState =
        state.status === "playing" || state.status === "loading" ? "playing" : state.status === "paused" ? "paused" : "none";
    }
  }, [state.status]);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      const eng = engineRef.current;
      if (!eng) return;
      if (e.code === "Space") {
        e.preventDefault();
        eng.toggle();
      } else if (e.key === "ArrowRight") eng.next();
      else if (e.key === "ArrowLeft") eng.prev();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Stop speech when leaving the page.
  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const pages = useMemo(() => (loadedBook ? groupByPage(loadedBook) : []), [loadedBook]);

  const toc = useMemo(() => {
    if (!loadedBook) return [];
    if (loadedBook.doc.outline.length) {
      return loadedBook.doc.outline.map((o) => ({
        title: o.title,
        page: o.page,
        depth: o.depth,
        sentence: loadedBook.doc.sentences.find((s) => s.page >= o.page)?.id ?? 0,
      }));
    }
    const entries: { title: string; page: number; depth: number; sentence: number }[] = [];
    loadedBook.doc.sentences.forEach((s, i) => {
      const prev = loadedBook.doc.sentences[i - 1];
      if (s.isChapter && !(prev?.isChapter && prev.paragraph === s.paragraph - 1)) {
        entries.push({ title: s.text, page: s.page, depth: 0, sentence: s.id });
      } else if (s.isChapter && entries.length) {
        entries[entries.length - 1].title += ` · ${s.text}`;
      }
    });
    return entries;
  }, [loadedBook]);

  const seek = useCallback((id: number) => engineRef.current?.seek(id), []);
  const seekAndPlay = useCallback((id: number) => engineRef.current?.play(id), []);

  const goToPage = (n: number) => {
    if (!loadedBook) return;
    const target = loadedBook.doc.sentences.find((s) => s.page >= n);
    if (target) {
      seek(target.id);
      setTimeout(() => scrollToCurrent(true), 50);
    }
  };

  // ─── render ──────────────────────────────────────────────

  if (book === null) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-950">
        <Loader2 className="h-6 w-6 animate-spin text-amber-500" />
      </div>
    );
  }
  if (book === "missing") {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-neutral-950 text-neutral-400">
        <p>This book isn&apos;t in your library on this device.</p>
        <Link href="/reader" className="text-amber-500 hover:text-amber-400">
          Back to library
        </Link>
      </div>
    );
  }

  const total = sentences.length;
  const progress = total > 1 ? state.index / (total - 1) : 0;
  const wordsLeft = Math.round(book.doc.wordCount * (1 - progress));
  const playing = state.status === "playing" || state.status === "loading";
  const activeVoice = allVoices.find((v) => v.key === voiceKey);

  return (
    <div className="min-h-screen bg-neutral-950 pb-44">
      {/* Top bar */}
      <header className="sticky top-0 z-30 border-b border-neutral-800 bg-neutral-950/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Link
            href="/reader"
            className="flex items-center gap-1.5 text-sm text-neutral-400 hover:text-white"
            aria-label="Back to library"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Library</span>
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-center text-sm font-medium text-white">{book.title}</h1>
          <form
            className="hidden items-center gap-1 text-xs text-neutral-400 sm:flex"
            onSubmit={(e) => {
              e.preventDefault();
              const n = parseInt(pageInput, 10);
              if (n >= 1) goToPage(n);
              setPageInput("");
            }}
          >
            Page
            <input
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))}
              placeholder={String(displayPage)}
              aria-label="Go to page"
              className="w-12 rounded border border-neutral-700 bg-neutral-900 px-1.5 py-1 text-center text-white placeholder:text-neutral-300 focus:border-amber-500 focus:outline-none"
            />
            of {book.doc.pageCount}
          </form>
          {toc.length > 0 && (
            <button
              onClick={() => setShowToc(true)}
              className="rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white"
              aria-label="Contents"
              title="Contents"
            >
              <ListTree className="h-5 w-5" />
            </button>
          )}
          <button
            onClick={() => setShowPage((v) => !v)}
            className={cn(
              "rounded-lg p-2 hover:bg-neutral-800 hover:text-white",
              showPage ? "text-amber-500" : "text-neutral-400",
            )}
            aria-label={showPage ? "Hide original page" : "Show original page"}
            title={showPage ? "Hide original page" : "Show original page"}
          >
            {showPage ? <BookOpenText className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
          </button>
        </div>
      </header>

      {book.doc.looksScanned && (
        <div className="mx-auto mt-4 max-w-2xl rounded-lg border border-amber-900/50 bg-amber-950/30 px-4 py-3 text-sm text-amber-200">
          Parts of this PDF are scanned images, so some pages have no readable text.
        </div>
      )}

      <div className={cn("mx-auto px-4 sm:px-6", showPage ? "max-w-6xl lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-10" : "max-w-2xl")}>
        <article className={cn(showPage && "hidden lg:block")}>
          {pages.map((g) => (
            <PageSection
              key={g.page}
              group={g}
              activeId={current?.page === g.page ? state.index : -1}
              wordIndex={current?.page === g.page ? state.wordIndex : null}
              onSeek={seekAndPlay}
            />
          ))}
          <p className="py-16 text-center text-sm text-neutral-600">The end.</p>
        </article>
        {showPage && (
          <aside className="pt-6 lg:sticky lg:top-20 lg:self-start">
            <div className="mb-3 flex items-center justify-between text-xs text-neutral-500">
              <span>Original page</span>
              <span>
                {displayPage} / {book.doc.pageCount}
              </span>
            </div>
            <PdfPageView bookId={book.id} page={displayPage} />
          </aside>
        )}
      </div>

      {followPaused && playing && (
        <button
          onClick={() => scrollToCurrent(true)}
          className="fixed bottom-40 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-neutral-800 px-4 py-2 text-sm text-white shadow-lg hover:bg-neutral-700"
        >
          <ChevronsDown className="h-4 w-4" /> Back to where I&apos;m reading
        </button>
      )}

      {notice && (
        <div className="fixed left-1/2 top-16 z-40 flex max-w-md -translate-x-1/2 items-start gap-3 rounded-lg border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm text-neutral-200 shadow-xl">
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Dismiss" className="text-neutral-500 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Table of contents */}
      {showToc && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50" onClick={() => setShowToc(false)}>
          <nav
            className="h-full w-full max-w-sm overflow-y-auto border-l border-neutral-800 bg-neutral-950 p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-semibold text-white">Contents</h2>
              <button onClick={() => setShowToc(false)} aria-label="Close" className="text-neutral-400 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="space-y-0.5">
              {toc.map((t, i) => {
                const isCurrent = t.sentence <= state.index && (toc[i + 1]?.sentence ?? Infinity) > state.index;
                return (
                  <li key={i}>
                    <button
                      onClick={() => {
                        seek(t.sentence);
                        setShowToc(false);
                        setTimeout(() => scrollToCurrent(true), 50);
                      }}
                      style={{ paddingLeft: `${0.75 + t.depth * 1}rem` }}
                      className={cn(
                        "flex w-full items-baseline gap-3 rounded-md py-2 pr-3 text-left text-sm hover:bg-neutral-800",
                        isCurrent ? "text-amber-400" : "text-neutral-300",
                      )}
                    >
                      <span className="flex-1">{t.title}</span>
                      <span className="text-xs text-neutral-600">{t.page}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      )}

      {/* Player */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-neutral-800 bg-neutral-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto max-w-3xl px-4 pt-3">
          <input
            type="range"
            min={0}
            max={Math.max(0, total - 1)}
            value={state.index}
            onChange={(e) => seek(Number(e.target.value))}
            aria-label="Position in book"
            className="h-1.5 w-full cursor-pointer accent-amber-500"
          />
          <div className="mt-1 flex justify-between text-[11px] text-neutral-500">
            <span>
              Page {displayPage} of {book.doc.pageCount} · {Math.round(progress * 100)}%
            </span>
            <span>{formatListenTime(wordsLeft, settings.rate)} left</span>
          </div>

          <div className="relative flex items-center justify-between py-3">
            {/* Voice */}
            <div className="relative sm:w-40">
              <button
                onClick={() => setPanel(panel === "voice" ? null : "voice")}
                aria-label="Choose voice"
                title="Choose voice"
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-neutral-300 hover:bg-neutral-800"
              >
                <Mic2 className="h-4 w-4 shrink-0 text-amber-500" />
                <span className="hidden truncate sm:inline">{activeVoice?.label ?? "Default voice"}</span>
              </button>
              <Popover open={panel === "voice"} onClose={() => setPanel(null)} className="left-0 w-80">
                {premiumVoices.length > 0 && (
                  <p className="px-2 pb-1 pt-1 text-[11px] uppercase tracking-wider text-neutral-500">
                    Premium neural voices
                  </p>
                )}
                {premiumVoices.map((v) => (
                  <VoiceRow key={v.key} v={v} active={v.key === voiceKey} onPick={(key) => setSettings((s) => ({ ...s, voiceKey: key }))} />
                ))}
                {premiumStatus?.enabled && !premiumStatus.signedIn && (
                  <Link href="/sign-in" className="mb-1 block rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-300 hover:bg-amber-500/20">
                    Sign in to unlock premium, studio-quality neural voices.
                  </Link>
                )}
                <p className="px-2 pb-1 pt-2 text-[11px] uppercase tracking-wider text-neutral-500">On this device</p>
                {browserVoices.length === 0 && (
                  <p className="px-2 py-2 text-xs text-neutral-500">Your browser&apos;s default voice will be used.</p>
                )}
                {browserVoices.map((v) => (
                  <VoiceRow key={v.key} v={v} active={v.key === voiceKey} onPick={(key) => setSettings((s) => ({ ...s, voiceKey: key }))} />
                ))}
                <p className="px-2 pb-1 pt-3 text-[11px] leading-relaxed text-neutral-500">
                  Tip: voices marked Natural, Premium or Enhanced sound the most human. Microsoft Edge includes free
                  Natural voices; on Mac and iPhone you can download Premium voices in Settings › Accessibility ›
                  Spoken Content.
                </p>
              </Popover>
            </div>

            {/* Transport */}
            <div className="flex items-center gap-1 sm:gap-3">
              <IconButton className="hidden sm:block" label="Previous paragraph" onClick={() => {
                const p = current ? loadedBook!.doc.paragraphs[current.paragraph] : null;
                const first = p?.sentenceIds[0] ?? 0;
                const target = state.index > first ? first : loadedBook!.doc.paragraphs[Math.max(0, (current?.paragraph ?? 0) - 1)]?.sentenceIds[0] ?? 0;
                seek(target);
              }}>
                <Rewind className="h-5 w-5" />
              </IconButton>
              <IconButton label="Previous sentence" onClick={() => engineRef.current?.prev()}>
                <SkipBack className="h-5 w-5" />
              </IconButton>
              <button
                onClick={() => engineRef.current?.toggle()}
                disabled={!engineReady}
                aria-label={playing ? "Pause" : "Play"}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-500 text-black shadow-lg shadow-amber-500/20 transition-transform hover:scale-105 hover:bg-amber-400 disabled:opacity-50"
              >
                {state.status === "loading" ? (
                  <Loader2 className="h-6 w-6 animate-spin" />
                ) : playing ? (
                  <Pause className="h-6 w-6 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-6 w-6 fill-current" />
                )}
              </button>
              <IconButton label="Next sentence" onClick={() => engineRef.current?.next()}>
                <SkipForward className="h-5 w-5" />
              </IconButton>
              <IconButton className="hidden sm:block" label="Next paragraph" onClick={() => {
                const next = loadedBook!.doc.paragraphs[(current?.paragraph ?? 0) + 1];
                if (next) seek(next.sentenceIds[0]);
              }}>
                <FastForward className="h-5 w-5" />
              </IconButton>
            </div>

            {/* Speed + settings */}
            <div className="flex items-center justify-end gap-1 sm:w-40">
              <div className="relative">
                <button
                  onClick={() => setPanel(panel === "speed" ? null : "speed")}
                  className="rounded-lg px-2.5 py-1.5 text-sm font-semibold tabular-nums text-neutral-200 hover:bg-neutral-800"
                  aria-label="Playback speed"
                >
                  {settings.rate}×
                </button>
                <Popover open={panel === "speed"} onClose={() => setPanel(null)} className="right-0 w-28">
                  {SPEEDS.map((r) => (
                    <button
                      key={r}
                      onClick={() => {
                        setSettings((s) => ({ ...s, rate: r }));
                        setPanel(null);
                      }}
                      className={cn(
                        "block w-full rounded-md px-3 py-1.5 text-left text-sm tabular-nums hover:bg-neutral-800",
                        r === settings.rate ? "text-amber-400" : "text-neutral-300",
                      )}
                    >
                      {r}×
                    </button>
                  ))}
                </Popover>
              </div>
              <div className="relative">
                <IconButton label="Listening settings" onClick={() => setPanel(panel === "settings" ? null : "settings")}>
                  <Settings2 className="h-5 w-5" />
                </IconButton>
                <Popover open={panel === "settings"} onClose={() => setPanel(null)} className="right-0 w-72 p-4">
                  <SettingsPanel settings={settings} onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))} />
                </Popover>
              </div>
            </div>
          </div>
          {state.error && <p className="pb-2 text-center text-xs text-red-400">{state.error}</p>}
        </div>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn("rounded-full p-2 text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-white", className)}
    >
      {children}
    </button>
  );
}

function VoiceRow({ v, active, onPick }: { v: VoiceOption; active: boolean; onPick: (key: string) => void }) {
  return (
    <button
      onClick={() => onPick(v.key)}
      className={cn(
        "flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-neutral-800",
        active && "bg-neutral-800",
      )}
    >
      <span className={cn("text-sm", active ? "text-amber-400" : "text-neutral-200")}>{v.label}</span>
      <span className="truncate text-[11px] text-neutral-500">{v.detail}</span>
    </button>
  );
}

const CUES: { value: PageTurnCue; label: string; hint: string }[] = [
  { value: "sound", label: "Page-turn sound", hint: "A soft paper swish" },
  { value: "announce", label: "Announce page", hint: "Says “Page 12”" },
  { value: "silent", label: "Silent", hint: "Just keep reading" },
];

function SettingsPanel({
  settings,
  onChange,
}: {
  settings: NarrationSettings;
  onChange: (patch: Partial<NarrationSettings>) => void;
}) {
  const pauseLabel = settings.pauseScale === 0 ? "None" : settings.pauseScale < 0.8 ? "Short" : settings.pauseScale > 1.3 ? "Long" : "Natural";
  return (
    <div className="space-y-5 text-sm">
      <div>
        <p className="mb-2 font-medium text-white">When a page turns</p>
        <div className="space-y-1">
          {CUES.map((c) => (
            <label key={c.value} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 hover:bg-neutral-800">
              <input
                type="radio"
                name="cue"
                checked={settings.pageTurnCue === c.value}
                onChange={() => onChange({ pageTurnCue: c.value })}
                className="accent-amber-500"
              />
              <span className="flex-1 text-neutral-200">{c.label}</span>
              <span className="text-[11px] text-neutral-500">{c.hint}</span>
            </label>
          ))}
        </div>
      </div>
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="font-medium text-white">Pauses at punctuation</p>
          <span className="text-xs text-neutral-400">{pauseLabel}</span>
        </div>
        <input
          type="range"
          min={0}
          max={2}
          step={0.1}
          value={settings.pauseScale}
          onChange={(e) => onChange({ pauseScale: Number(e.target.value) })}
          className="w-full accent-amber-500"
          aria-label="Pause length"
        />
        <p className="mt-1 text-[11px] text-neutral-500">
          How long to breathe after commas, sentences, paragraphs and chapter titles.
        </p>
      </div>
      <p className="text-[11px] text-neutral-500">Shortcuts: Space play/pause · ← → previous/next sentence</p>
    </div>
  );
}
