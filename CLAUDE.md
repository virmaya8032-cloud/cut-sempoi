# CLAUDE.md — Cut Sempoi

**The owner's master prompt in `docs/MASTER_PROMPT.md` is the official specification. Follow it exactly.**
Read it, this file, README.md and PROGRESS.md before any work.

Key rules (from the master prompt, section 27):
- Fully functional features only: no mockups, no dummy buttons, no fake progress bars.
- Every effect/transition/filter shown in preview must appear in the exported file.
- Never mark a feature done in PROGRESS.md unless it works. Document limitations honestly.
- Free, offline, local processing only. No paid APIs, no ads, no tracking, no login, no uploads.
- English UI by default, Bahasa Melayu optional (`src/i18n`).
- Deploy: Firebase Hosting ONLY (site "cut-sempoi" in Firebase project "desksempoi"; static app files, no database/auth/storage; user media never uploaded).
- Release process (owner's standing instruction, step by step, NEVER straight to live):
  1. Make the change. 2. Run `npm run lint`, `npm run test`, `npm run build`, and `npm run e2e` for changes to editing/export/import.
     Fix anything that fails; do not continue until all pass.
  3. Deploy a TEST link only: `firebase hosting:channel:deploy test --expires 7d`. Give the owner the test URL it prints
     and a short checklist of what to try on iPhone (most important) and Android.
  4. Wait. Only when the owner says the test is OK, publish live: `firebase deploy --only hosting`.
  5. Tell the owner the live URL and what changed. Update PROGRESS.md.
- Never claim something works on iPhone/Android unless the owner tested it on the device; say "tested in Chromium only" otherwise.
- Update PROGRESS.md after each phase.

## Commands
npm install · npm run dev · npm run build · npm run test · npm run lint · npm run e2e (real-media export tests, needs ffprobe)

## Architecture
- `src/lib/types.ts` data model · `db.ts` IndexedDB storage · `media.ts` import/validation
- `glfx.ts` WebGL colour/effects/chroma-key shader (WebGL1 so iPhone Safari works; do not rely on ctx.filter)
- `presets.ts` filters, effects, transitions, text animations, speed presets, aspect ratios
- `timeline.ts` pure timeline maths (unit tested) · `render.ts` frame compositor used by preview AND export
- `exportVideo.ts` WebCodecs + mp4-muxer/webm-muxer export, `audioMix.ts` OfflineAudioContext mix
