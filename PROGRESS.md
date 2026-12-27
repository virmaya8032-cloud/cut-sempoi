# PROGRESS — Cut Sempoi 1.0.0

Spec: `docs/MASTER_PROMPT.md`. Legend: [x] working and tested · [~] partly working (see note) · [ ] not done.
Items are only ticked when they work in the real app.

## Phase status
| Phase | Status |
|---|---|
| 1 Foundation | done — every dashboard tile now opens a working page |
| 2 Video Editor | done — e2e tested with real media (16/16) |
| 3 Photo Editor | done — e2e tested (4000×3000 JPG, 4K, transparent PNG) |
| 4 Advanced Editing | not started |
| 5 Audio and Text | not started |
| 6 Templates | mostly done — 20 video + 20 photo templates, slideshow (e2e tested); animated GIF stickers and video drawing pending |
| 7 4K Processing | partly — 4K export tested; photo enhancer/upscaler and video enhancer built (shader-based, no AI model) |
| 8 Extra Tools | done — 24 tools working; GIF, compressor, splitter, collage e2e tested; MP3 not available (WAV instead) |
| 9 PWA and Optimization | not started |
| 10 Final Testing | not started |

## Log
- Session 1: Project created (React + TS + Vite + Tailwind + Zustand + vite-plugin-pwa). No previous source existed.
  Logo (C + S, scissor loops, play symbol) and all PWA icon sizes incl. maskable generated.
  Core libraries written: data model, IndexedDB storage, media import/validation, WebGL effects engine,
  filter/effect/transition catalog, timeline maths.
- Phase 1 done: splash, dashboard, project list (search/rename/duplicate/delete/backup/restore), recovery prompt,
  autosave, storage display, Settings (language EN/MS, storage, clear data, device capabilities), My Exports.
- Phase 2 done: video editor with multi-track timeline, preview engine, export (WebCodecs + MP4/WebM muxers).
  Also built early: transitions, effects, filters, text, stickers, captions, keyframes, chroma key, blur regions.
  E2E (tests/e2e/run.mjs) with ffmpeg-generated real files: 1080p30 MP4, 720p25 WebM, 2160p MP4 all verified by ffprobe
  for resolution, fps, duration and A/V sync; corrupted file rejected; undo/redo; autosave + reload. 19 unit tests.
- Phase 3 done: photo editor (crop with draggable frame + aspect presets, rotate, flip, straighten, perspective,
  adjustments incl. noise reduction, filters, LUTs, effects, retouch brushes, background removal/replacement,
  layers, text, stickers, drawing, canvas resize, before/after slider, export JPG/PNG/WebP(/AVIF where supported)
  at original/4K/custom size with optional EXIF keep + GPS removal). E2E now 21/21.
  Fixed: accessibility bug where button groups were wrapped in <label>; MP4 now defaults back to H.264.

- Phases 6 & 8 (this session): Templates page (20 video + 20 photo, beat-cut option), Slideshow generator, Toolbox with
  all 24 tools, 4K Quality Enhancer page (before/after slider, upscaled vs native labelling). Video tools reuse the tested
  export engine. E2E now 27/27 (adds GIF, photo compressor, splitter, collage, template, slideshow-with-music export).

- Owner approved Firebase Hosting (link only; videos/photos stay on device). Added `firebase.json` (cache headers so PWA
  updates arrive) and a GitHub Actions workflow that lints, tests, builds and deploys on push to main. Not yet deployed:
  Live at https://cut-sempoi.web.app (site "cut-sempoi" inside Firebase project "desksempoi"; first deploy by owner from PC).

- Redesign (owner request, from approved mockup): home screen with big New Video / Edit Photo cards, trending
  templates row (opens the template directly), quick tools grid, continue editing, bottom navigation with a
  glowing + Create button; glowing background, gradient icon tiles; same style in Toolbox and page headers.
  Footer on home + Settings → About: "Cut Sempoi v{version} · Updated {build date}" and
  "© 2026 Veramuthutimrayan / KerjaSempoi · All rights reserved." (filled in at build time).
  E2E 27/27 after redesign.

- iPhone/Android fixes (owner reported: video could not be imported/edited on the phone). Fixed in code, NOT yet
  verified on a real device (no WebKit in the test container; tested in Chromium only):
  · video loading waited for a frame that iPhone Safari never loads until play/seek → now plays muted inline
    for one frame, then pauses (media.ts loadVideo)
  · file picker now attached to the page (iPhone can lose files from a detached input) + handles Cancel
  · Safari refusing to store a picked File in IndexedDB → retried as a plain Blob copy
  · preview video with sound is unlocked inside the Play tap; falls back to muted playback instead of freezing
  · template "Media + music": music now has its own tap (iPhone allows one file picker per tap)
- Home-screen icons: iPhone full-bleed apple-touch-icon 180/167/152 (+ root copies), Android maskable 192/512 with the
  whole logo inside the round safe zone, favicon.ico, iOS web-app meta tags (full-screen, title "Cut Sempoi"),
  safe-area padding for notch/home bar. Release process changed to TEST link first, live only after owner OK.
- Owner tested on iPhone: import now works, but preview playhead raced ahead and sound stuttered. Cause: preview
  followed the wall clock and re-seeked the video every time it fell behind (phones decode HEVC/4K slower).
  Fix: during playback the timeline follows the playing video's own clock; no seeks on the clock video;
  volume/rate only set when changed. Checked in Chromium with 6x CPU slowdown: steady playhead, no errors.
  Not yet re-tested on iPhone.

## Feature checklist (by spec section)
### 2 Branding
- [x] Owner-supplied logo (clapperboard, play, scissors, "Cut Sempoi") used for app icons, splash and header · [x] PWA icons 48–512 + maskable + apple-touch (scripts/gen-icons.mjs from scripts/logo-source.jpg)
- [x] Animated splash (≤2 s, reduced motion) · [x] Dark purple + neon pink theme matching the logo (pink #ff2d95, purple #9d3bff)

### 3 Dashboard
- [x] All dashboard entry tiles open working pages · [x] Recent / drafts with thumbnail, date, duration, resolution
- [x] Search · [x] Rename · [x] Duplicate · [x] Delete (with confirmation) · [x] Storage management

### 4 Video editor
- [x] Import videos/photos · [x] Multi-layer timeline · [x] Multiple video (overlay layers) + 4 audio tracks
- [x] Trim · [x] Split · [x] Merge (clips join on export) · [x] Duplicate/delete · [x] Crop/resize · [x] Rotate/flip
- [x] Reverse · [x] Freeze frame · [x] Extract frame (original resolution PNG) · [x] Clip duration · [x] Drag reorder
- [x] Pinch-zoom timeline (+ctrl-wheel, buttons) · [x] Snapping · [x] PiP / video + image overlays · [x] Background blur (canvas blurred-video background)
- [x] Chroma key · [~] Masking (crop + region blur only; shape masks not yet) · [x] Blend modes · [x] Opacity · [x] Keyframes (position, scale, rotation, opacity, blur-region position)
- [ ] Stabilization · [ ] Motion/object tracking (manual keyframed tracking only) · [x] Manual face/object blur + pixelate
- [x] Full-screen preview · [x] Frame-by-frame (buttons + arrow keys) · [x] Undo/redo (300 steps)

### 5 Photo editor
- [x] Crop/rotate/flip/resize/straighten/perspective (keystone) · [x] Aspect presets + freeform · [x] Canvas resize
- [x] Layers (show/hide, reorder, delete) · [x] Image overlays · [x] Transparent bg · [x] Bg replacement (colour/image/blur) · [~] Bg removal (local flood-fill auto for plain backgrounds + manual erase/keep brushes; AI model not yet)
- [x] Object removal (heal brush, diffusion fill — best for small objects) · [x] Blur brush + portrait blur · [x] Retouch (smooth skin, blemish heal, whiten teeth, eye enhance, red-eye)
- [x] Sharpen · [x] Noise reduction (bilateral) · [x] Selective adjust (lighten/darken brushes) · [x] Clone stamp · [x] Healing · [x] Before/after slider

### 6–7 4K video/photo
- [x] 4K import · [x] 4K/DCI/custom export · [x] 24–60 fps · [x] Codec choice H.264/HEVC/VP9/AV1 (only codecs the device supports are offered)
- [x] No silent downgrade · [~] Photo formats (import whatever the browser decodes: JPG/PNG/WebP/AVIF/GIF everywhere, HEIC in Safari, TIFF in Safari only) · [x] Original-res photo export · [x] Metadata keep/strip + GPS removal (JPG)

### 8 Quality enhancer
- [x] HD/FHD/2K/4K upscaling (photo: step-wise high-quality resampling; video: export at a higher resolution) · [x] Sharpen/denoise/low-light/colour/contrast · [x] Before/after slider (photo)
- [x] Native vs upscaled labelling, no claim of restoring detail · [~] Portrait mode and old-photo restoration (gentle denoise/colour/contrast; scratches via Retouch → Heal) · [ ] Optional local AI model (not included)

### 9 Speed · 10 Transitions · 11 Effects · 12 Filters
- [x] 0.1–100x · [x] Speed presets (7, as ramped segments) · [x] Custom speed graph (6 segments) · [ ] Frame interpolation · [ ] Pitch-preserving audio
- [x] 30 transitions with preview/duration/intensity/apply-all (verified in export)
- [x] 30 effects with intensity/start/end · [x] 16 filter categories (34 filters) · [x] Manual adjustments
- [ ] HSL · [ ] RGB curves · [ ] Colour wheels · [x] LUT import (.cube) · [x] Presets save/copy/paste/apply-all

### 13 Text · 14 Subtitles · 15 Audio · 16 Stickers
- [x] Text styling (all listed incl. curved, gradient, glow) · [x] 13 text animations · [x] Custom fonts
- [x] SRT/VTT import/export · [x] Caption styles/karaoke/word highlight · [x] Burn-in · [ ] Auto captions (local model)
- [x] Audio import · [x] Extract audio · [x] Voice-over · [x] Fades/volume · [ ] EQ/effects/voice changer
- [x] Waveform · [ ] Beat detect/sync · [x] Normalize · [x] Ducking · [x] Balance · [ ] SFX library
- [~] Emoji, PNG/logo/watermark, shapes, arrows, boxes, bubbles, countdown, clock, frame border done · GIF animation and drawing tool pending

### 17 Slideshow · 18 Templates · 19 Aspect · 20 Export · 21 Toolbox · 22 Storage
- [x] Slideshow generator (styles, order, aspect, up to 4K, beat match; e2e exported with music) · [x] 20 video templates (Ken Burns, transitions, text, beat cuts) · [x] 20 photo templates
- [x] All aspect ratios + custom + fit/fill/colour or blurred background
- [x] Export MP4/WebM · [x] GIF (Video to GIF tool) · [x] Photo JPG/PNG/WebP (+AVIF where the browser can encode) · [~] Audio WAV yes, MP3 no (no free encoder bundled)
- [x] Progress/ETA/size estimate/cancel/share/output verification · [x] Batch photo processing (compress/convert/resize) · [~] Batch video: splitter exports parts in sequence
- [x] 24 toolbox tools: compress, convert, to audio (WAV), to GIF, image→video, resize/aspect, merge, split, audio cutter, frame extractor, speed, blur (opens editor), metadata viewer, photo compress/convert/resize, collage, background remover (opens editor), image→PNG, HEIC→JPG (Safari only), JPG→PNG, photo enhancer, video enhancer, 4K upscaler
- [x] Autosave · [x] Recovery · [x] Backup import/export (.cutsempoi) · [x] Cache clear

## Known limitations
- Export speed depends on the device: in the headless test container (no GPU) 1080p renders at ~7 fps; real phones/PCs with hardware encoding are faster.
- Where the browser has no AAC encoder (e.g. Chrome on Linux), MP4 audio is Opus. Safari (iPhone/Mac) and Chrome on Windows/Android use AAC.
- Audio for export is decoded fully into memory; very long videos (>30 min) may exceed memory on phones.
- Changing speed changes audio pitch (no pitch-preserving time-stretch yet).
- HEIC/HEIF only opens in browsers that can decode it (Safari).
- Audio export is WAV only; MP3 encoding is not bundled. GIF frame timing is in 1/100 s steps, so 12 fps GIFs play at 12.5 fps.
- Upscaling uses resampling + sharpening, not AI super-resolution; it cannot recreate detail.
- Metadata viewer measures frame rate by playing ~1 s of video; codec names are not available from the browser.
- Very large photos above ~16.7 MP cannot be exported at full size on iPhone/iPad (Safari canvas limit); the app warns and asks for a smaller size.
- Physical Android/iPhone testing has not been done yet; only desktop Chromium (headless) is tested.

## QA fixes (Arahan-Claude.md) — tested in Chromium only, not yet on iPhone/Android
- Back now returns to where a page was opened from (Toolbox, Home shortcut); direct links go to a logical parent; scroll restored. (`src/store/app.ts`, `Page.tsx`)
- Dialogs: focus moves in, Tab is trapped, background inert, Escape closes the top dialog, focus returns. (`src/components/ui.tsx`)
- Full Bahasa Melayu for Home, nav, Create, storage, settings, privacy, exports, toolbox, toasts; persists after reload.
- Storage shows calculating / not available states instead of "0 B". Hero + badge no longer overlaps at 320px / 200% zoom.
- Slider labels no longer repeat the value (Photo Resizer "Quality"). Empty My Exports has Create / Toolbox buttons.
- Export: double-click cannot start two exports, "Try again" after errors, full storage keeps the video for "Save to device", preview URL leak fixed. Batch photo double-click guarded.
- Results: QA-100 matrix 80/100 → 100/100; new regression suite 82/82; unit 21/21; e2e 27/27; lint and build clean.
- Not tested: Firefox, WebKit/Safari (not installed here), real phones. Not deployed.
- Rerun: `npm run qa` (100-case matrix) or `npm run qa:all` (all QA suites).

## Owner report: slow upload, fast/silent playback, crop — tested in Chromium only, not yet on iPhone/Android
- Import no longer waits for the file to be copied into device storage: the editor opens as soon as the video is read; the copy finishes in the background with a "Saving media…" banner (`src/lib/media.ts`, `App.tsx`).
- Playback: the iPhone "unlock" step paused and re-muted the clip that had just started (frozen picture, playhead racing, no sound). Play now starts the clips under the playhead with sound inside the tap; the playhead waits while the video buffers (`render.ts` startPlayback/stalled, `VideoEditor.tsx`).
- Crop: ratio buttons (Free, Original, 9:16, 16:9, 1:1, 4:5, 5:4, 3:4, 4:3, 2:3, 3:2, 1.91:1, 2:1, 21:9, plus custom W:H) and a crop box on the video itself (drag to move, corners to resize); optionally changes the video size to the ratio (`src/editor/CropOverlay.tsx`, `CropPanel`).
- QA-100 100/100, regression 85/85, unit 21/21, e2e 27/27, lint/build clean.

## v1.1.0
- Version number raised to 1.1.0 (footer and Settings read it from package.json; raise it on every release).
- Free crop: when the drag ends, the video size follows the crop box shape (no bars). Tested in Chromium only.

## v1.2.0
- The chosen crop size is saved on the clip and the project: it stays selected when Crop is reopened or the app is reloaded, new clips get it automatically, and "Apply to all clips" sets it on every clip. Tested in Chromium only.

## v1.3.0 — missing editing functions (owner: "many functions not complete") — tested in Chromium only
- Clip Animation (In / Out): Fade, Zoom In, Zoom Out, Slide Left/Right/Up/Down, Spin, Pop, Blur, Swing, Shake, with duration. Drawn by the shared renderer, so it is the same in preview and export (`render.ts` clipAnimExtra, `ClipAnimPanel`).
- Mask: Circle, Rectangle, Heart, Star, Split line; position, size, width/height, rotation, invert. Same renderer → in export (`render.ts` maskPath, `MaskPanel`).
- Replace clip: swap the media of a clip and keep its place, length and edits (saved crop ratio re-applied).
- Every slider now has an accessible name (screen readers).
- Checked with an exported file: fade-in first frame dark, flash visible inside a 30% circle mask and black outside (MEDIA-ANIM).
- QA-100 100/100, regression 88/88, unit 21/21, e2e 27/27, lint/build clean.
- Not done (honest): voice changer, text-to-speech and automatic captions need online services or would not match the export; not added.
- Known: in one heavy parallel test run the trim export missed single-frame flashes twice; not reproduced in ~30 later runs. Watch for frame accuracy on slow phones.

## v1.3.1
- `npm audit`: 0 vulnerabilities. The 4 moderate warnings came from an old `glob` inside the PWA build tool (build time only, never in the app). Fixed with an npm override to glob 15. Build, unit tests, QA-100 and e2e all pass again.

## v1.4.0 — see it before you choose it (owner: templates had no preview) — tested in Chromium only
- Templates (20 video, 20 photo) show a real picture on the cards and on Home; opening a video template plays it with built-in sample pictures before any upload. Same renderer as the editor. Nothing is stored in projects or media.
- Card pictures are made ahead of time (`npm run thumbs` after changing a template) so Home has no drawing work; drawn on the spot if a picture is missing.
- Filters, effects, transitions and clip animations are picked from pictures of the user's own clip (`LookGrid.tsx`); filters/effects also in the photo editor. Picking a transition or animation plays that part.
- Template titles are shrunk to fit the frame (`textFit.ts`); captions of four photo templates moved off the photo.
- Fixed: the preview could stay black when a device needs more than about 0.5 s to decode a frame (MEDIA-SLOWSEEK).
- Playwright 192/192 (QA-100 + 92 regression), unit 21/21, e2e 27/27, lint/build clean, npm audit 0.
- v1.3.1: the owner's deploy output showed the live Hosting URL and no channel URL, so it probably went live; phone test result not reported yet.
- v1.4.1 (bug hunt, tested in Chromium only; not yet tried on a real phone). Fixed:
  - Voice-over recording was never added on browsers that record .webm (read as a video).
  - Export repeated an old frame (about 1 in 3 frames of the 30 fps numbered test video). Now 0 wrong frames.
  - Split: both halves shared their settings; motion, effect times, fades and in/out animations were wrong at the cut.
  - Speed curves cut the clip again on every tap; now replaced, with "Remove curve". Freeze works at clip edges.
  - Touch: a swipe scrolls the timeline (hold to move a clip); tapping a clip jumps to it.
  - Preview: black at the end, new text invisible while paused, tiny preview with a panel open, no full screen on
    browsers without the API, text animations play when picked, ducking and cross-fade match the export.
  - Export: stops with the file name if a file cannot be opened (was black), keeps the screen on, right file extension.
  - Captions: free typing of times, style shown only when there are captions. Split says why it did nothing.
  Checks: lint, 27 unit, 195 Playwright, 27 real-media, npm audit 0.
  Known: volume above 1.00 is heard only in the export (the panel says so).
