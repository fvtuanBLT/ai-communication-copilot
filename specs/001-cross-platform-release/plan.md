# Plan

- Interface text: `src/shared/i18n.ts`. English is the key, so a missing translation is a type error. No library.
- Updates: `electron-updater` against GitHub Releases. Download in the background, install on request or on quit.
- macOS: same loopback call as Windows (documented for 14.2+). Interpreter paths in `src/main/python.ts`. Ad-hoc signature. Usage strings in Info.plist.
- Without permission macOS returns an already `ended` audio track and no error; `assertLive` turns that into a message.
- CI: `ci.yml` runs on both systems and is reused by `release.yml`, so nothing is published that was not opened first.
