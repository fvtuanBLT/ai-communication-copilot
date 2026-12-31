# AI Communication Copilot

A local desktop app (Windows, macOS experimental) that listens to system audio and microphone, transcribes
speech, and suggests what the user should say next — grounded in documents the user
loaded. It suggests. The user speaks.

Use cases: job interviews, client calls, partner negotiation, customer support,
meetings, language practice. Same core, different mode config.

Not a chatbot. Not interview-only. Not a cloud service.

Current work: `specs/`. This file wins on any conflict.

---

## Hard rules

Violating any of these is a bug, not a tradeoff.

- **Never invent facts.** No made-up prices, dates, commitments, credentials, or
  achievements. Missing data → say it is missing. Offer a cautious answer or a
  clarifying question instead.
- **Every answer carries provenance.** Each claim is tagged: from a loaded document /
  general knowledge / AI inference / unknown. The user must be able to open the exact
  source passage.
- **Suggest only.** The app never sends a message, speaks, or takes an outside action.
- **The app is silent. It never emits audio.** No notification beep, no chime, no
  TTS, no `<audio>`, nothing connected to `AudioContext.destination`. It runs
  during interviews and client calls, where a sound at the wrong moment is heard
  by the other side — worse than any wrong answer it could produce. It also closes
  a feedback path, since system-audio loopback would otherwise record this app's
  own output back into the transcript; `restrictOwnAudio: true` is the second
  lock on that. `src/silence.test.ts` greps for every way sound gets added by
  hand and fails the build.
- **API keys** never live in source, the renderer bundle, logs, or git. Store via
  Electron `safeStorage` (DPAPI-backed on Windows). `.env` for dev only, gitignored.
- **Never bypass** another app's recording restrictions or DRM.
- **Never report a feature done on mock data.** If it only works with fixtures, say so.
- Documents and transcripts stay on disk by default. Only the retrieved snippets and
  the rolling conversation window go to the model — never the whole knowledge base,
  never raw audio files.

---

## Answer style — the product

This is what makes the app good or useless. The generated answer must sound like a
person talking, not a document being read aloud.

Required:
- Lead with the answer. No warm-up.
- Short sentences. Common words.
- Default lengths: simple question 1–3 sentences; needs explaining 2–4; technical,
  as long as accuracy demands and no longer.
- Complex situation → a few short points, not a paragraph.

Forbidden:
- Flowery language, corporate filler ("leverage synergies", "at the end of the day").
- Restating the question before answering.
- Showing off with hard vocabulary.
- Answering longer than needed.
- Speaking a commitment on the user's behalf.
- Faking knowledge of something the retrieval did not find.
- Deliberately adding grammar errors to sound non-native.

The test: the user reads the suggestion once and can say it in their own words.
If it reads like a speech, it failed.

Four output shapes, user-switchable: **Natural** (default) · **Short** · **Detailed** ·
**Structured**. Plus live rewrites: shorter / easier to say / more formal / less formal
/ more direct / softer / switch language / bullet points only. Rewrites change wording,
never facts.

---

## Stack

- Electron + TypeScript + React + Vite (via `electron-vite`)
- `node:sqlite` with FTS5 — documents, chunks, settings
- `@google/genai` for Gemini
- `mammoth` (DOCX) and `unpdf` (PDF); plain text needs no library
- STT as a separate Python sidecar process (`stt/server.py`, faster-whisper)

**Zero native modules, and it stays that way.** The target machine has no MSVC
build tools, so anything needing `node-gyp` fails at install. `node:sqlite` was
measured on this machine first: Electron 44.8.0 / Node 24.22.0 / SQLite 3.53.4,
FTS5 present, `remove_diacritics 2` matching "bao gia" against "Báo giá". It is
still flagged experimental upstream and prints one warning — every statement is
confined to `src/main/db.ts` so swapping the driver is a one-file change.

Do not add a dependency for something the stdlib or a native platform API already does.
No cloud backend. No vector database.

Four environment facts that cost time if forgotten:
- `electron-vite dev` rebuilds the main process only at startup. Editing
  `src/providers/` or `src/core/` hot-reloads nothing — restart the dev server
  or you will be testing the previous build and not know it.
- Killing the dev server leaves the Electron processes orphaned, still holding
  the userData lock. The next `npm run dev` then floods
  `Unable to move the cache: Access is denied`, bumps to another port and exits,
  while the stale window stays on screen looking current. Check with
  `Get-Process electron` and stop them before restarting.
- Node's strip-only TypeScript (how `npm run check` runs `.ts` with no build
  step) rejects **parameter properties** (`constructor(private x: T)`), enums,
  and namespaces. Use plain fields.
- Automated runs must set `COPILOT_USER_DATA` to a throwaway folder, or they open
  the user's real documents and settings.
- Editor terminals (VS Code, Claude Code) export `ELECTRON_RUN_AS_NODE=1`, which
  makes `electron.exe` boot as plain Node and `app` come back undefined.
  `electron.vite.config.ts` deletes it; any new launch path must too.
- `assetsInlineLimit: 0` in the renderer build is load-bearing. Vite otherwise
  inlines the audio worklet as a `data:` URL, which the page's
  `script-src 'self'` refuses — capture then dies at the moment you press Start
  with "Unable to load a worklet's module". Loosen the build, not the CSP.
- `app.setName()` is pinned in `src/main/index.ts`. Without it, userData is
  `ai-communication-copilot` in dev and `AI Communication Copilot` once
  packaged, and every document, setting and the API key appear to vanish on
  first install.

---

## Architecture

```
main/        audio capture · STT sidecar lifecycle · SQLite · credential store
shared/      IPC contracts and shared types
renderer/    React UI
core/        retrieval · conversation context · answer generation · question detection
providers/   GeminiAdapter · SttEngine   ← the only swappable boundaries
```

**`core/` must not know Gemini exists.** It calls an interface. Only `providers/`
names a vendor. Same for STT: `core/` consumes a transcript stream, it does not know
whether Whisper or a cloud API produced it.

Each module testable alone. No god file. No abstraction with one implementation and
no second one planned.

---

## Speech to text

`stt/server.py` is a Python sidecar: raw 16-bit mono PCM at 16 kHz in on stdin,
one JSON object per line out on stdout. No network, no files, no audio output.
`src/main/stt.ts` owns its lifecycle; `core/` never sees it, it only receives
transcript events.

**Model choice was measured on the target machine** (Ryzen 3 3200U, 2C/4T, no
CUDA, 5.9 GB RAM), transcribing 143 s of speech:

| model | idle | with both cores contended |
|-------|------|---------------------------|
| base  | 4.36x realtime | **3.64x** |
| small | 1.37x realtime | **0.92x** |

`small` drops below realtime under load, which means it falls behind during a
call and never catches up. `base` is the default for that reason, not because
it is more accurate. Vietnamese produces more tokens per second than the
English used in the benchmark, so treat these as an optimistic bound. Settings
exposes the model so a faster machine can move up without a code change.

There is no CUDA path on this hardware. A cloud engine (Deepgram / AssemblyAI)
is the fallback if accuracy proves unacceptable — same sidecar boundary, no
change above it.

Whisper hallucinates on silence — Vietnamese audio reliably produces memorised
YouTube outros ("Hãy subscribe cho kênh…") with high confidence. Segments are
filtered on the model's own `no_speech_prob` and `avg_logprob`, which was
measured to be sufficient on its own; the phrase blocklist and the energy floor
are backup. The energy floor is deliberately far below speech level so it can
never be the thing that drops a quiet speaker.

Segmentation is energy-based VAD in the sidecar: an adaptive noise floor, 0.7 s
of silence to close an utterance, 15 s hard cap so a monologue still streams.
The floor only adapts while nobody is speaking, so a long sentence cannot drag
the threshold up over itself.

---

## Audio capture

Two sources, both selectable in the UI:

**System audio** — Electron's native Windows loopback via
`session.setDisplayMediaRequestHandler` with `audio: 'loopback'`. No native module.
Measured on Electron 44.8.0, and the exact shape matters:

- The handler grants `{ audio: 'loopback' }` **alone**. No `desktopCapturer`
  call, no screen enumeration, no source list. Do not reintroduce them.
- The renderer asks for `video: false` and still gets the audio track. Never
  request video — capturing the screen for an hour of meeting costs CPU for a
  track that is thrown away.
- The track arrives as 48 kHz, deviceId `loopback`, label "System audio".
- **Disable `echoCancellation`, `noiseSuppression` and `autoGainControl`.** They
  default to ON and they are voice-call DSP aimed at microphones. On an already
  clean digital mix they only do damage: with them on, a 0.0800 test tone came
  back 0.0799 and the track was forced to mono. With them off the tone came back
  0.0800 exactly, in stereo — so downmix to mono before STT.
- `navigator.mediaDevices` is undefined on an opaque origin. A `data:` URL will
  not work; the page must load over `file://` or `http://localhost`.

**Microphone** — normal `getUserMedia`. Device labels are readable from
`enumerateDevices()` **without** requesting permission first, so the picker can be
populated before the user is ever prompted. Unlike system audio, leave the DSP on:
a microphone is acoustic and genuinely benefits from it.

**Phone calls**: there is no API that reads audio from a phone. The supported path is
the phone on speakerphone next to the laptop, picked up by the laptop mic. The app
does not know or care that the source is a phone — it is just an input device. Keep
this note in the audio module so nobody goes hunting for a phone API later.

**Auto-arm on launch**: the user wants the app listening as soon as it opens. Default
ON, enabled after a first-run consent screen. Non-negotiable safeguards:
- A red indicator is visible whenever audio is being captured.
- A global hotkey stops capture instantly.
- Raw audio is discarded after transcription unless the user explicitly enables
  retention.
- Recording other people may require their consent — surface this once at first run;
  it is the user's call, not the app's.

Handle device disconnect and permission denial without crashing the session. Verify
devices before starting. Show input level so the user knows it is actually hearing
something.

---

## Gemini adapter

- Call `ListModels` at runtime, let the user pick in Settings, fall back to manual
  model ID entry. **Do not hardcode a model ID anywhere** — the Flash line is renamed
  often and old IDs get shut down. One default in config, one place.
- Handle timeout, network failure, 429, and quota exhaustion with backoff and retry.
- Surface connection status, call count, and last error in the UI.
- On free-tier exhaustion: say so clearly, keep the transcript and session state,
  **never** silently switch to a paid tier. Let the user continue manually or retry.
- Free tier content may be used to improve the provider's products — state this in the
  privacy settings screen.
- Settings needs: test connection, replace key, delete key.

**Model routing, all measured on this account 2026-11-17** (`src/providers/gemini.ts`,
`withFallback` in `src/core/answer.ts`):
- **No `thinkingConfig`.** `thinkingBudget: 0` made every model (3.5/3.7/3.8 Flash)
  hang until the timeout, even on "say hello"; `thinkingLevel: 'low'` hung too and
  `'minimal'` is rejected. Without it the same calls answered in ~2s. It once
  halved first-word time — re-measure before bringing it back.
- **Stall detection, 8s without a byte.** A hung model otherwise ate the full 30s:
  the first answer took 38.6s. The SDK reports its own abort as a plain
  `AbortError`, which used to read as "Yêu cầu đã bị hủy" and was never retried —
  check which signal fired, never the error's name.
- **Fallback model** (Settings, suggested from ListModels: first `flash-lite`).
  Switches on overload, network, stall, and the primary's own free quota — on the
  free tier each model has a separate allowance, and Flash-Lite answered in ~1.6s
  while every Flash model returned 503. Never on auth or config. Always labelled
  in the UI with the reason; only ever to the model the user picked; never paid.
- **Bench**: a primary that just failed is skipped for 5 minutes, so the second
  question does not re-pay the 8s stall (9.4s → 1.2s measured). With a fallback
  waiting, the primary gets 1 retry instead of 3.
- "Incomplete JSON segment at the end" is the HTTP stream cut mid-answer — it is
  a network failure, retried and fail-over-able.

---

## Retrieval

SQLite FTS5 keyword search first. The knowledge base is small; full-text search is
enough. Add embeddings only after measuring that FTS5 is actually insufficient.

Three things in `src/core/retrieval.ts` are there because measurement demanded
them, not taste — do not simplify them away without re-measuring:
- Query text is split on non-alphanumerics before it reaches `MATCH`. `"`, `*`,
  `:`, `^`, `-` and the bare words `AND`/`OR`/`NEAR` are FTS5 syntax, so
  `what's the "premium" rate?` throws instead of searching.
- Stopwords are filtered on the **accented** token. Folding first eats "bảo" as
  the filler "bao (nhiêu)" and loses the subject of the question.
- Results are re-ranked by how many **distinct** query terms a chunk contains,
  bm25 only breaking ties, because bm25 alone lets a chunk repeating "API"
  forty times outrank one containing every word asked for. Coverage is counted
  over a token set, never `includes()` — substring matching fires "mat" on
  "mắt" and "api" on "rapid", which ties every chunk and silently disables the
  whole re-rank.

Flow: detect topic and intent → decide what information is needed → search → rank →
inject only the top snippets → generate → show sources.

Documents: PDF, DOCX, TXT, Markdown, CSV, pasted text. Drag-drop, multi-select, inline
notes, edit, rename, recategorize, delete. Re-index on change, remove from index on
delete. The user never edits code to update the AI's knowledge.

Categories: personal profile · experience · projects · goals · company · products ·
customers & FAQ · pricing & terms · domain knowledge · meeting notes · Q&A samples ·
saved conversations · personal communication rules · custom.

Per document: name, category, created/updated, source, processing status, extracted
text, error if any.

Prefer recent, verified, mode-relevant documents. Never promote an inference to a fact.

When retrieval finds nothing important, say so — "Chưa tìm thấy đủ thông tin để trả
lời chính xác" — then offer a cautious answer, a request for more data, a clarifying
question, or a blank box for the user to write their own.

---

## Two failures that looked like a dead pipeline

Both were found by measurement, not reading, and both presented as "audio is
captured but nothing is transcribed":

- **A restarted sidecar killed its replacement.** `start()` kills the old
  process and spawns a new one, but the old process's `close` event arrives
  afterwards and the handler ran unconditionally — nulling `this.proc` (the
  *live* process) and reporting `stopped`. Audio then went nowhere while the
  meter still moved. The handler now ignores events from a process that is no
  longer the current one. Any similar lifecycle handler needs the same guard.
- **The voice detector latched open and never cut a sentence.** The noise floor
  was frozen while speaking and the same threshold opened and closed the gate.
  With `autoGainControl` on the microphone the floor rises during quiet
  passages, the level never fell back under the threshold, and the detector
  believed someone was talking forever — pausing for two seconds did nothing
  and no sentence was ever emitted. It now estimates noise as a rolling 25th
  percentile that keeps updating regardless of state, with separate open (2.5x)
  and close (1.5x) ratios. Those ratios are measured, not chosen: a laptop mic
  with AGC delivers speech at roughly 3x its own noise floor, so the original
  4x gate refused to open on ordinary speech.
- **Echo cancellation ate the test, not the audio.** The microphone keeps
  Chromium's default DSP, which removes whatever this machine is rendering from
  the mic signal. Testing the mic by playing a recording through the speakers
  therefore yields silence and looks exactly like a broken pipeline. Test by
  speaking, or with a source this computer does not render.

Two diagnostics exist because of these, and both should stay. `SttStatus.fedSeconds`
reports seconds of audio that actually reached the recogniser, separating "never
arrived" from "arrived and was not recognised". The `level` event reports the
detector's current RMS, its noise estimate and the threshold it must clear, so
"it cannot hear me" is a number on screen rather than a guess. Neither carries
audio or text.

## Question detection

`src/core/question.ts` is the valve on the whole app: every true costs a Gemini
request and a free-tier day is spent in minutes if small talk triggers it. It is
deliberately conservative — a missed question costs one click, a false positive
costs quota and puts a wrong suggestion on screen mid-call.

Three rules it learned the hard way, all covered by tests:
- Match on word boundaries, never `includes()`. `"kể"` folds to `"ke"` and fires
  on the English word `"makes"`.
- Filter stopwords on the **accented** token. Folding first eats `"bảo"` as the
  filler `"bao (nhiêu)"`.
- An opener like `"Để tôi chia sẻ…"` / `"Let me explain…"` contains request
  words but asks nothing of the user. Self-led openers suppress the request rule.

Segments attributed to the microphone are not auto-answered — that is the user's
own voice. Attribution compares per-source levels over the segment's window and
returns `unknown` unless one source clearly dominated; an unknown speaker still
gets answered.

## When to call the model

Transcript lines appear constantly. Most are not questions. Calling the model on every
line burns the free quota in minutes.

- Generate only when a **complete** question or intent is detected — silence detection
  plus debounce, never on partial transcript.
- Detect: direct and indirect questions, requests to explain or give an example,
  objections, follow-ups, confirmation requests, pricing/commitment asks, topic-close
  signals, and new information that invalidates a previous answer.
- Follow-up questions need prior turns merged in.
- Cancel an in-flight generation when a newer question supersedes it.
- Skip the call if the transcript has not meaningfully changed.
- Never assert speaker identity when the audio does not support it.
- Target 2–5s from question heard to answer shown. Measure per module. This is a
  target, not a promise.

The conversation window (`conversationWindow` in `src/core/question.ts`) goes to
the **model only**. Retrieval sees the question, plus — for a bare follow-up — the
previous question. Feeding the transcript into the search used to pull every earlier
topic into the sources. The prompt says the window is never a source of owned facts.

Conversation memory: current topic, recent questions and answers, confirmed facts,
open negotiation points, unanswered questions, things the user will not disclose,
goal of the conversation. Rolling window plus summarization — never the full history
in every request. Session memory and the long-term knowledge base are separate stores;
nothing becomes long-term memory automatically. The user can view, edit, and delete
saved facts.

---

## Modes

Interview · Business Partner · Customer Support · Meeting Assistant · Language Coach ·
General Communication.

One shared core. `src/core/modes.ts` holds all six as data: goal, priority
document categories, and the rules appended to the system prompt. A mode is
never a branch in the generation code — adding the seventh means adding an entry
and nothing else. Priority categories only break ties within the same retrieval
coverage tier, so a mode can never promote an irrelevant chunk.

Before generating, identify the communication goal: inform, explain, persuade,
negotiate, clarify, decline politely, buy time, handle an objection, apologize,
confirm agreement, propose an option, or ask a question back.

Mode-specific hard limits: Customer Support must never invent prices, policies, or
deadlines. Business Partner must not offer a discount unless the user supplied the
negotiation floor. Interview must answer honestly about missing experience and pivot
to real strengths.

---

## UI

Minimal, laptop-sized, four regions: Workspace selector · Knowledge Base · live
Conversation (transcript, timestamps, detected question, current topic) · AI Suggestion
(answer, key points, sources, shorten/rephrase/copy/rate buttons).

Control bar: mode · audio source · start/stop · Gemini status · model config · settings
· save status.

Compact Mode: latest transcript, detected question, suggested answer. Nothing else.
Same window, CSS-hidden — never unmounted, because the capture panel owns the live
audio engine. `Ctrl+Alt+C` toggles it; `Ctrl+Shift+K` stays the emergency stop and the
two must never share a key. The red indicator stays visible in Compact.

**No hiding from screen share.** `setContentProtection` is deliberately not used. Several
open-source "copilots" sell invisibility to the other side as the feature; this app
does not. Not being on a shared screen is the user's call.

**Borrow ideas, not code, from GPL/AGPL projects.** Pluely (GPL-3.0) and Natively
(AGPL-3.0) were studied for UX patterns. Copying their code would relicense this
project. Only MIT/Apache code may be copied, with attribution.

UI text: English in the code, Vietnamese in `src/shared/i18n.ts`. `t()` only accepts keys
of that table, so a missing translation fails the type check. Prompts and question word
lists are behaviour, not UI text, and are not translated.

No decorative animation. The UI must never freeze during capture, indexing, or an API
call — all three run off the render thread.

---

## Build order

**Phase 1 — the vertical slice. Nothing else starts until this works for real:**

```
load a document → type a question → FTS5 retrieves → Gemini answers → sources shown
```

Then:

2. **Audio** — system loopback and mic, device check, start/stop. Tested against real
   Zoom/Meet on the actual machine, not fixtures.
3. **Realtime** — incremental transcript, question detection, context management,
   follow-ups.
4. **Modes** — the six configs.
5. **Ship** — security pass, latency tuning, quota handling, Windows packaging, setup
   guide.

Never implement a whole phase without testing it.

---

## Done means

1. The user loads documents without touching code; extraction and search are correct.
2. Gemini connects via Settings; model is configurable without a code change.
3. Answers are grounded in loaded documents, with openable sources.
4. No invented personal facts, prices, or commitments.
5. System audio captures on the target Windows machine, verified against a real
   meeting app.
6. Transcript updates incrementally; questions are detected at sane moments.
7. Answers are short and natural enough to say out loud.
8. Stop is instant, API and quota errors are legible, privacy settings are honored.

Tested on the real machine with real data. Mock data does not count.
