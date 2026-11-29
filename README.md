# Listen: turn any PDF into an audiobook

Drop in a PDF (a book, paper or document) and Listen reads it back to you like an audiobook. It uses natural pauses, understands punctuation, and follows along page by page.

## Run it on your computer

You need [Node.js](https://nodejs.org) (the LTS version, 20 or newer).

```bash
git clone https://github.com/isobleaux/ARCVAULT.git listen
cd listen
npm install
npm run dev
```

Then open **http://localhost:3000** in your browser. Press `Ctrl+C` in the terminal to stop it.

For the fastest, production-quality version, run `npm run build` and then `npm start` instead of `npm run dev`.

## Using it

1. **Import a PDF:** drag it onto the page or click the box to choose a file. It's prepared once and saved in your library.
2. **Press play:** the current sentence is highlighted and the spoken word lights up as it's read.
3. **Jump around:** click any sentence to start there, use ⏮ ⏭ for the previous or next sentence (⏪ ⏩ for paragraphs), drag the progress bar, type a page number at the top, or open the contents list.
4. **Change the voice:** click the 🎤 voice button at the bottom left.
5. **Change the speed:** click the `1×` button (0.75× to 3×).
6. **Listening settings (⚙):** choose what happens when a page turns (page-flip sound, spoken "Page 12", or silent) and how long to pause at punctuation.
7. **See the real page:** the 📄 button at the top right shows the original PDF page next to the text.

Shortcuts: **Space** plays and pauses, **← / →** go to the previous or next sentence. Headphone and lock-screen controls work too. Your place in every book is saved automatically.

## Getting the most natural voice

- **Free:** Listen picks the best voice your device has. **Microsoft Edge** includes very natural "Natural" voices. On a **Mac or iPhone**, download a Premium or Enhanced voice in Settings › Accessibility › Spoken Content, and it appears in the voice list.
- **Studio quality (optional, paid):** get an API key from [ElevenLabs](https://elevenlabs.io). Copy `.env.example` to `.env.local`, paste the key after `ELEVENLABS_API_KEY=`, and restart the app. Neural voices then appear at the top of the voice list and are used by default. If your credits run out, Listen switches to a built-in voice and keeps reading.

## What it does under the hood

- **Reads the layout:** removes running headers, footers and page numbers, rejoins words hyphenated across lines, detects chapter titles, and joins paragraphs that continue onto the next page so a sentence is never cut off by a page turn.
- **Understands punctuation:** splits sentences without being fooled by "Dr.", "e.g." or initials. Pauses are tuned to the punctuation: short for commas, longer for full stops, questions and ellipses, longer still for paragraph ends and chapters. Text is normalized for speech: "e.g." → "for example", "1914–1918" → "1914 to 1918", "Chapter IV" → "Chapter 4", and citation markers are dropped.
- **Privacy:** books stay in your browser (IndexedDB). Nothing is uploaded, except the sentence being spoken when you use an ElevenLabs voice.

Limitation: scanned PDFs (photos of pages) have no text layer, so they can't be read aloud without OCR.

## Code map

- `src/modules/reader/`: PDF text pipeline, speech normalization, narration engine, voice engines
- `src/components/reader/`: library and reader screens
- `src/app/api/tts/`: server proxy for ElevenLabs (keeps the API key off the browser)
