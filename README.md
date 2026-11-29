This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Listen: PDF → audiobook reader

Open **`/reader`** (the **Listen** link in the header) and drop in any PDF: a book, paper or document. It's read back to you like an audiobook.

- **Understands the layout.** Running headers, footers and page numbers are removed. Words hyphenated across lines are rejoined ("narra- / tion" → "narration"). Headings and chapters are detected, and paragraphs that continue onto the next page are stitched together so a sentence is never cut off at a page turn.
- **Understands punctuation.** Text is split into sentences (abbreviation-safe: "Dr. Watson", "e.g.", initials). Each pause is tuned: short for commas and semicolons, longer for full stops, questions and ellipses, longer again for paragraph ends and chapter titles. Speech is normalized: "e.g." → "for example", dashes become spoken pauses, "1914–1918" → "1914 to 1918", "Chapter IV" → "Chapter 4", and citation/footnote markers are dropped.
- **Knows when pages turn.** Every sentence knows its page. On a turn you get a soft page-flip sound, a spoken "Page 12", or silence (your choice). The view and the optional original-page panel follow along.
- **Natural voices.** The most natural voice on the device is picked automatically (Edge "Natural", Apple "Premium/Enhanced", Google voices). For studio-quality narration, set `ELEVENLABS_API_KEY` (optional `ELEVENLABS_MODEL_ID`, default `eleven_multilingual_v2`). Signed-in users then get ElevenLabs neural voices with word-level timing. Each sentence is sent with its neighbours so intonation flows naturally, and the next sentences are prefetched for gapless playback. If the service fails (e.g. quota), the reader falls back to a built-in voice.
- **Player.** Play/pause, sentence and paragraph skip, 0.75–3× speed, adjustable pause length, a progress bar with time remaining, contents (from the PDF outline or detected chapters), go-to-page, click any sentence to start there, keyboard shortcuts (Space, ←/→) and lock-screen/headphone controls.
- **Library.** Books and your reading position are stored in the browser (IndexedDB). Nothing is uploaded unless premium voices are used, and then only the text being spoken.

Scanned PDFs (images of pages) have no text layer and need OCR first.

Code: `src/modules/reader/` (text pipeline, narration engine, speech engines), `src/components/reader/` (UI), `src/app/api/tts/` (ElevenLabs proxy).
