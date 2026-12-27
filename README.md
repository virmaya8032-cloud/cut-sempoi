# Cut Sempoi

Free video and photo editor that runs in your browser. No login, no ads, no uploads: your media stays on your device.

**Open the app:** https://cut-sempoi.web.app

## Features
- Video editor: multi-track timeline, trim, split, crop, speed curves, transitions, filters, effects, masks, keyframes, chroma key
- Text, stickers, captions (SRT / VTT), music, voice-over and auto-ducking
- Photo editor: filters, retouch, background removal, text and layers
- 40 video and photo templates, slideshow maker and 24 quick tools
- Export to MP4 or WebM, up to 4K when the device can encode it
- Installable (PWA), works offline, English and Bahasa Melayu

## Development
```
npm install
npm run dev      # local server
npm run lint
npm run test     # unit tests
npm run build
npm run e2e      # real-media export tests (needs ffmpeg/ffprobe)
```
Built with React, TypeScript, Vite, Tailwind CSS and Zustand.

Automated tests run in Chromium only.

## Copyright
All rights reserved. The code is public to read, but no licence is given to reuse it.
