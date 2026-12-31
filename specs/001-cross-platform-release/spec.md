# 001: Cross-platform release

**Goal.** Someone who reads only English can install the app on Windows and use it, and every release is built, tested and published by a tag instead of by hand.

**In scope**
- English and Vietnamese interface, following the system language.
- One running copy at a time.
- Windows installs update themselves, never during a call.
- An experimental macOS build, tested as far as a hosted runner allows.

**Out of scope:** code signing, macOS auto-update, new copilot features.

**Done when**
1. The packaged Windows app turns system audio into a transcript and a detected question.
2. An installed 0.2.0 updates itself to 0.2.1.
3. A tag publishes installers for both platforms after the checks pass.
4. The README says which of these were tested, and where.
