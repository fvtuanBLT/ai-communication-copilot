# AI Communication Copilot

A desktop copilot for live conversations. It listens to the call on your own computer, transcribes it there, notices when someone asks you a question, and shows a short answer drawn from documents you loaded, with the source. It suggests. You speak.

Electron, TypeScript, React. Windows first, macOS experimental. [Download](https://github.com/fvtuanBLT/ai-communication-copilot/releases/latest).

![The app window](docs/app.png)

## What it does

- **Hears both sides.** System audio and microphone, captured separately, with no bot joining the call.
- **Transcribes on the device.** faster-whisper runs as a local process. Audio is never saved and never uploaded.
- **Spots questions.** Only a complete question triggers an answer, in English or Vietnamese.
- **Answers from your documents.** PDF, DOCX, TXT, MD and CSV are searched with SQLite FTS5. When the documents do not cover a question, it says so.
- **Stays out of the way.** A small always-on-top window for calls, six conversation modes, and one hotkey that stops listening from any app.

What leaves the computer: the question, the recent transcript and the matching excerpts go to the Gemini API, using your own key.

## What has been tested where

| | Windows | macOS (Apple silicon) |
|---|---|---|
| Unit tests and type check | Yes | Yes, GitHub-hosted Mac |
| Installer builds, packaged app opens and is usable | Yes | Yes, GitHub-hosted Mac |
| Speech recognition process, spoken question to text | Yes | Yes, GitHub-hosted Mac |
| Capturing system audio, end to end | Yes, on a real Windows 11 laptop | **No. I do not own a Mac** |
| Auto-update from GitHub Releases | Yes, 0.2.0 to 0.2.1, on a GitHub-hosted machine | Off. It needs an Apple Developer ID |

Electron documents system-audio loopback for macOS 14.2 and later, and the permission text and failure handling are in place. Until someone runs it on a real Mac, treat that build as experimental.

## Design decisions

- **No native modules.** Windows system audio comes from Electron's own loopback, and SQLite from Node. Nothing to compile, on either platform.
- **Speech recognition is a separate process.** It is CPU-heavy and the part most likely to be replaced. It reads raw audio on stdin and writes JSON lines on stdout; the rest of the app does not know which engine is behind it.
- **The app cannot make a sound.** A chime during a call is worse than a wrong suggestion, so a test fails the build if anyone adds one.
- **It does not hide from screen sharing.** `setContentProtection` is left out on purpose.
- **Figures are guarded.** A rewritten answer that contains a number missing from the original is blocked.
- **The renderer is sandboxed.** Only the IPC channels listed in `src/shared/types.ts` reach it. The API key is encrypted by the operating system and stays in the main process.

Longer notes, including the bugs that were hardest to find, are in [CLAUDE.md](CLAUDE.md).

## Run it

Needs Node.js 24, and Python 3.10 or newer for speech recognition.

```bash
npm install
npm run dev
```

Then open Settings, paste a Gemini API key, test the connection, and install speech recognition.

| Command | |
|---|---|
| `npm run check` | Unit tests. No network, no API key |
| `npm run typecheck` | TypeScript |
| `npm run package` | Installer for the current platform, into `dist/` |
| `npm run smoke` | Opens the built app and uses it. Run `npm run build` first |

## Releases

Pushing a `v*` tag runs the tests, builds and opens the packaged app on Windows and macOS, and publishes only if all of it passes. Windows installs update themselves from there and never restart in the middle of a call. A last job installs the previous release, lets it update itself, and checks that the user's data is still there.

The builds are not code-signed, so Windows SmartScreen and macOS Gatekeeper will warn on first open.

## Layout

```
src/main/       windows, capture permissions, SQLite, key storage, updater, IPC
src/preload/    the bridge: only the declared channels
src/renderer/   React interface and the audio capture engine
src/core/       question detection, retrieval, prompts, answers. Knows no vendor
src/providers/  Gemini
src/shared/     types and interface text (English and Vietnamese)
stt/server.py   speech recognition process
```

## About

Built by [Phan Văn Tuấn](https://phanvantuan-portfolio.vercel.app) with Claude Code. A personal project. The source is here to read; no licence to reuse it is granted. [Vietnamese guide](docs/vi/huong-dan-test.md).
