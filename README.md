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

## Use it on your iPhone

**At home (same Wi-Fi as your Mac):**

1. On the Mac, in the `listen` folder, run `npm run build` and then `npm start`. Use these instead of `npm run dev`, which doesn't fully work for other devices.
2. The terminal prints a **Network** address such as `http://192.168.1.23:3000`. If your Mac asks whether to allow incoming connections for "node", click **Allow**.
3. On the iPhone (on the same Wi-Fi), open that address in **Safari**.
4. Tap **Share → Add to Home Screen**. Listen now opens full-screen from its own icon.

The Mac has to be on, with `npm start` running in the terminal. Books you import on the iPhone are saved on the iPhone.

**Anywhere (put it online):** deploy it to Vercel (see below). You get a permanent `https://` address that works on any network, and you add it to the home screen the same way.

**iPhone tips:**
- If you hear nothing, check the **silent switch** and the volume.
- Keep the app on screen while listening: iOS pauses web speech when the phone locks or you switch apps. To stop the screen dimming, set **Settings → Display & Brightness → Auto-Lock** to a longer time.
- For a more natural free voice, go to **Settings → Accessibility → Read & Speak (Spoken Content) → Voices → English** and download an **Enhanced** or **Premium** voice (for example *Ava (Premium)*). Then pick it in Listen's 🎤 menu.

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

## Put it online with Vercel (free)

1. Sign in at [vercel.com](https://vercel.com) with **Continue with GitHub**.
2. Click **Add New… → Project**, find this repository and click **Import**. If you don't see it, click **Configure GitHub App** and give Vercel access to it.
3. Before you deploy, open **Environment Variables** and add:
   - `APP_PASSWORD`: a password of your choice. Anyone opening the app must enter it once per device.
   - `ELEVENLABS_API_KEY` (optional): for studio-quality voices.
4. Click **Deploy**. When it finishes you get an address like `https://listen-yourname.vercel.app`.

Every push to `main` redeploys automatically. If you change an environment variable later, go to **Deployments → ⋯ → Redeploy** so it takes effect.

## What it does under the hood

- **Reads the layout:** removes running headers, footers and page numbers, rejoins words hyphenated across lines, detects chapter titles, and joins paragraphs that continue onto the next page so a sentence is never cut off by a page turn.
- **Understands punctuation:** splits sentences without being fooled by "Dr.", "e.g." or initials. Pauses are tuned to the punctuation: short for commas, longer for full stops, questions and ellipses, longer still for paragraph ends and chapters. Text is normalized for speech: "e.g." → "for example", "1914–1918" → "1914 to 1918", "Chapter IV" → "Chapter 4", and citation markers are dropped.
- **Privacy:** books stay in your browser (IndexedDB). Nothing is uploaded, except the sentence being spoken when you use an ElevenLabs voice.

Limitation: scanned PDFs (photos of pages) have no text layer, so they can't be read aloud without OCR.

## Code map

- `src/modules/reader/`: PDF text pipeline, speech normalization, narration engine, voice engines
- `src/components/reader/`: library and reader screens
- `src/app/api/tts/`: server proxy for ElevenLabs (keeps the API key off the browser)
