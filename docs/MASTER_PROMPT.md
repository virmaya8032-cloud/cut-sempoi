# CUT SEMPOI — Complete Master Prompt (official specification)

This is the owner's master prompt (arahan). It consolidates and supersedes all earlier instructions.
Every development session must follow it. Copied verbatim from the owner's message.

```
PROJECT: CUT SEMPOI
VERSION: 1.0.0
TAGLINE: Easy Edits, Stunning Results!

Build a professional all-in-one Video and Photo Editing application called CUT SEMPOI.
Combine the best editing capabilities inspired by CapCut and Kwai, with an original interface,
original branding and independent implementation.
Read all existing project files, including CLAUDE.md, README.md and PROGRESS.md, before starting development.
This master prompt consolidates and supersedes previous development instructions.

1. CORE REQUIREMENTS
- Completely free to use. - No subscriptions. - No advertisements. - No premium restrictions.
- No mandatory watermark. - No paid APIs. - No login required. - No social media features.
- No credit or token system. - No artificial daily usage limits. - English as the default language.
- Optional Bahasa Melayu language. - Android, iOS and desktop support. - Installable PWA.
- Offline functionality. - Local media processing. - No automatic media uploads. - No user tracking.
- Support native 4K video and photo editing. - Support original-resolution media. - Professional-quality output.

2. BRANDING AND VISUAL IDENTITY
Application Name: Cut Sempoi. Tagline: Easy Edits, Stunning Results! Version: 1.0.0
Design: premium modern dark theme; neon turquoise and electric purple accents; elegant gradients;
professional typography; smooth animations; rounded modern interface; minimal and clean layout;
responsive mobile-first design; professional SVG icons; consistent visual hierarchy.
Logo: original combination of letters C and S; incorporate scissors and a play symbol; minimalist premium
appearance; suitable for mobile app icons; generate all required PWA icon sizes; adaptive and maskable icons.
Splash Screen: animated logo; subtle neon glow; display tagline; max two seconds; respect reduced motion.

3. HOME DASHBOARD
New Video Project, Edit Photo, Video Templates, Photo Templates, Recent Projects, Draft Projects,
Photo Slideshow, 4K Quality Enhancer, Video Converter, Video Compressor, Photo Converter, Photo Compressor,
My Exports, Editing Toolbox, Settings.
Include: project thumbnails, last edited date, project duration, resolution information, search projects,
rename, duplicate, delete projects, storage management.

4. PROFESSIONAL VIDEO EDITOR
Import multiple videos and photos; multi-layer timeline; multiple video and audio tracks; trim and split;
cut and merge; duplicate and delete; crop and resize; rotate and flip; reverse video; freeze frame;
extract individual frames; adjustable clip duration; drag and drop arrangement; pinch-to-zoom timeline;
timeline snapping; picture-in-picture; video overlay; image overlay; background blur; background replacement;
chroma key green screen; masking; blending modes; opacity adjustment; keyframe animation; video stabilization;
motion tracking; object tracking; manual face blur; manual object blur; full-screen preview;
frame-by-frame navigation; unlimited undo and redo where memory permits.
Keyframe controls for position, rotation, scale, opacity, effects and blur regions.

5. PROFESSIONAL PHOTO EDITOR
Basic: crop, rotate, flip, resize, straighten, perspective correction, freeform crop, aspect ratio presets,
canvas resizing, image layers, layer management, image overlay, transparent background, background replacement.
Advanced: background removal, object removal, background blur, portrait blur, face smoothing, skin retouching,
blemish removal, teeth whitening, eye enhancement, sharpening, noise reduction, red-eye correction,
selective adjustments, clone stamp, healing brush, before and after comparison.
Manual alternatives when advanced local processing is unavailable. Preserve original facial identity by
default. Do not automatically reshape facial features.

6. NATIVE 4K VIDEO SUPPORT
Resolutions: 3840x2160, 2160x3840, 2160x2160, 4096x2160 DCI, original, custom.
Frame rates: 24, 25, 30, 50, 60. Formats where compatible: MP4, MOV, WebM, MKV, AVI.
Codecs where available: H.264, H.265/HEVC, VP9, AV1.
Preserve source resolution; adjustable bitrate and frame rate; high-quality rendering; A/V sync;
preserve aspect ratio; avoid unnecessary recompression; hardware acceleration;
never silently downgrade export resolution.

7. NATIVE 4K PHOTO SUPPORT
Formats where compatible: JPG, JPEG, PNG, WebP, HEIC, HEIF, AVIF, TIFF.
Native 4K photo editing; higher-than-4K import; original-resolution export; 4K UHD export;
transparent PNG export; lossless export where supported; adjustable JPEG quality; high-quality resizing;
batch image processing; extract original-resolution video frames; optional metadata preservation;
optional location metadata removal.

8. VIDEO AND PHOTO QUALITY ENHANCER
HD, Full HD, 2K enhancement; 4K upscaling; image and video sharpening; noise reduction; low-light
enhancement; color restoration; contrast enhancement; detail enhancement; compression artifact reduction;
portrait enhancement; old photo restoration where supported.
Optional local AI: free appropriately licensed local models; WebGPU where available; ONNX Runtime Web;
CPU alternatives; download large models only when requested; show download size beforehand; local processing.
Clearly distinguish native 4K from upscaled 4K. Never claim upscaling restores missing detail.
Before-and-after comparison slider.

9. SPEED CONTROL
Slow and fast motion; 0.1x to 100x; speed curves; speed ramping; custom speed graphs; smooth slow motion
and frame interpolation where supported; maintain audio pitch where supported.
Presets: Montage, Hero, Bullet Time, Jump Cut, Flash In, Flash Out, Cinematic.

10. VIDEO TRANSITIONS (at least 30, fully functional)
Fade, Dissolve, Zoom In, Zoom Out, Flash, Camera Shake, Slide Left/Right/Up/Down, Swipe, Spin, Glitch, Blur,
Light Leak, Film Burn, Cube, Flip, Wipe, Cinematic, Bounce, Circular Reveal, Ripple, Pixelate, Stretch,
Motion Blur, Lens Zoom, Color Flash, Split Screen, Cross Zoom.
Each: live preview, duration adjustment, intensity where applicable, apply-to-all, accurate final export.

11. VIDEO AND PHOTO EFFECTS (original)
Cinematic, VHS Retro, Glitch, Neon Glow, Motion Blur, Camera Shake, RGB Split, Film Grain, Sparkle, Rain,
Snow, Fire, Smoke, Lightning, Bokeh, Light Leak, Vintage, Old Film, Dreamy, Mirror, Fisheye, Pixelate,
Mosaic, Lens Flare, Double Exposure, Black and White, Comic Style, Sketch, Cartoon Style, Soft Glow.
Adjustable intensity and effect duration.

12. FILTERS AND COLOR GRADING
Categories: Cinematic, Portrait, Beauty, Food, Travel, Nature, Black and White, Warm, Cool, Vintage, Retro,
Wedding, Night, HDR Style, Professional, Landscape.
Manual: brightness, contrast, saturation, exposure, highlights, shadows, temperature, tint, sharpness,
vignette, fade, vibrance, clarity, HSL, RGB curves, color wheels, white balance, LUT import.
Reset; save custom presets; copy and paste adjustments; apply to multiple clips or photos.

13. TEXT AND ANIMATIONS
Add text; multiple layers; custom font import; size; color; stroke; shadow; neon glow; background;
gradient; curved text; alignment; letter spacing; line spacing; opacity; rotation; keyframes; duration.
Animations: Typewriter, Fade In, Fade Out, Bounce, Pop Up, Zoom, Slide, Glitch, Neon, Karaoke,
Word by Word, Letter by Letter, Cinematic Titles.

14. SUBTITLE AND CAPTION EDITOR
Manual subtitles; import/export SRT and VTT; timing editor; word highlighting; animated captions;
multiple styles; karaoke captions; positioning; burn into video; Malay and English text.
Optional automatic captions: free local speech models; English and Bahasa Melayu; manual corrections;
no paid transcription APIs; no automatic audio uploads.

15. AUDIO AND MUSIC EDITOR
Import MP3, WAV, M4A, AAC, OGG; extract audio from video; record voice-over; multiple audio tracks;
trimming; splitting; volume; fade in/out; noise reduction; equalizer; bass boost; echo and reverb;
voice changer; waveform; beat detection; automatic beat sync; normalization; background music;
sound effects library; mute original audio; audio ducking; left/right balance.
Only original, royalty-free or appropriately licensed music and sound effects.

16. STICKERS AND GRAPHIC ELEMENTS
Emoji; animated stickers; GIF support; transparent PNG import; arrows and circles; highlight boxes;
drawing tools; shapes; speech bubbles; countdown timers; digital clock; custom logo; optional custom
watermark; borders and frames; animated graphic elements.
Resizing, rotation, positioning, opacity and keyframe animation.

17. AUTOMATIC PHOTO SLIDESHOW
Import multiple photos; auto arrange; Ken Burns; zoom and pan; music sync; auto beat matching;
adjustable photo duration; auto transitions; cinematic, wedding, birthday, family, travel slideshows;
4K slideshow export.

18. EDITABLE VIDEO AND PHOTO TEMPLATES
At least 20 original video templates and 20 original photo templates.
Categories: Trending, Birthday, Wedding, Love, Family, Travel, Cinematic, Motivation, Business, Festival,
Before and After, Photo Beat, News, Educational, Professional Introduction, Anniversary, Graduation,
Sports, Memories, Product Promotion.
Workflow: select template; import media; auto timing and effects; customize text and music; preview;
export in selected resolution. Every template fully editable.

19. ASPECT RATIOS
9:16, 16:9, 1:1, 4:5, 3:4, 4:3, 2:3, 3:2, 21:9, original, custom. Automatic fit, fill, crop and background.

20. PROFESSIONAL EXPORT SYSTEM
Quality: Original, 480p, 720p, 1080p, 1440p, 2160p 4K, custom.
Video: MP4, WebM, MOV where supported, GIF. Photo: JPG, PNG, WebP, AVIF where supported.
Audio: MP3, WAV, AAC where supported.
Adjustable resolution, quality, bitrate, frame rate; codec selection; estimated file size; estimated
remaining time; real-time progress; cancel; save to device; share; batch export; no mandatory watermark.
Validate actual output resolution, frame rate, audio sync and duration.

21. ADDITIONAL TOOLBOX
Video Compressor, Video Converter, Video to MP3, Video to GIF, Image to Video, Video Resizer,
Video Merger, Video Splitter, Audio Cutter, Frame Extractor, Video Speed Changer, Video Blur Editor,
Video Metadata Viewer, Photo Compressor, Photo Converter, Photo Resizer, Photo Collage Maker,
Background Remover, Image to PNG, HEIC to JPG, JPG to PNG, Photo Quality Enhancer,
Video Quality Enhancer, 4K Upscaler.

22. PROJECT AND STORAGE MANAGEMENT
Auto save; multiple projects; rename; duplicate; delete with confirmation; recover unsaved projects;
thumbnails; search; storage usage display; backup; import/export project files; clear temporary cache;
automatic temporary file cleanup. Never delete or overwrite original user media without explicit action.

23. TECHNOLOGY STACK
React, TypeScript, Vite, Tailwind CSS, Zustand, FFmpeg.wasm, WebCodecs API, Web Audio API, Canvas API,
WebGL, WebGPU, ONNX Runtime Web, IndexedDB, Origin Private File System, Service Workers, Web Workers,
PWA Manifest, Lucide Icons. Hardware acceleration when available. WebCodecs primary; FFmpeg.wasm fallback
when memory and licensing permit. Avoid unnecessary dependencies.

24. PERFORMANCE OPTIMIZATION
Hardware acceleration; proxy editing; low-res preview; full-res final render; lazy loading; background
processing; efficient memory; chunked processing; temp cleanup; low-memory devices; prevent crashes;
check storage before export; release unused media; never load whole large videos into RAM; responsive touch.
Optimize for Android and iPhone. Clear warnings when a feature exceeds device capability.

25. PRIVACY AND SECURITY
Local processing; no automatic uploads; no ads; no analytics; no personal info; no mandatory account;
no Firebase; no paid API keys; no hidden external services; self-host assets; request permissions only
when required; validate imported media and project files; protect local data; clear storage deletion option.

26. DEVELOPMENT PHASES
1 Foundation (inspect code, preserve features, architecture, branding, dashboard, navigation, projects)
2 Video Editor (import, multi-layer timeline, preview engine, trim/split/merge, basic export, audio sync)
3 Photo Editor (high-res editing, adjustments, layers and overlays, filters and export)
4 Advanced Editing (keyframes, speed curves, chroma key, masking, transitions, effects, tracking, stabilization)
5 Audio and Text (audio editing, voice recording, music sync, animated text, subtitles, auto captions)
6 Templates (video templates, photo templates, slideshow, stickers and graphics)
7 4K Processing (native 4K video and photo, 4K export, quality enhancement, optional local AI upscaling)
8 Extra Tools (conversion, compression, photo conversion, background removal, utilities)
9 PWA and Optimization (offline, install, performance, storage, memory)
10 Final Testing (automated, real media, mobile, export validation, bug fixing, production build, docs)

27. MANDATORY DEVELOPMENT RULES
Start implementation immediately. Do not stop after a plan. Fully functional, no mockups, no fake progress
bars, no dummy functionality. Every enabled button must work. Every effect must appear in exported media.
Preserve working functionality. Translate existing Malay UI text into English. Original branding.
No proprietary code, copyrighted templates or protected assets. No paid services, premium locks or
unnecessary cloud dependencies. Continue through all phases. Resolve errors independently. Do not
repeatedly request confirmation for routine decisions. Maintain PROGRESS.md after every phase.
Maintain a feature completion checklist. Never falsely mark unfinished features as done. Document
unsupported features. Provide functional alternatives. Do not deploy publicly without permission.

28. TESTING REQUIREMENTS
Video/photo import; multiple tracks; timeline; A/V sync; transitions; photo editing; undo/redo; project
recovery; offline; export cancellation; low memory; insufficient storage; unsupported formats; corrupted
files; long projects; native 4K video and photo export; Android, iPhone, desktop compatibility.
Use real media. Validate exports with FFmpeg/FFprobe. Run: npm install, npm run build, npm run test,
npm run lint. Do not claim physical device compatibility without testing.

29. FINAL DELIVERABLES
Source code; video editor; photo editor; native 4K where supported; quality enhancer; editable templates;
production build; PWA install; logo and icons; English UI; README.md; CLAUDE.md; PROGRESS.md;
installation guide; user guide; testing report; feature checklist; known limitations;
dependency and asset license list.

FINAL INSTRUCTION
Complete, professional, independent, free. Prioritize functionality, output quality, performance,
simplicity and privacy. Easy for beginners, powerful for advanced creators. Start coding immediately.
Continue through every phase. Do not stop at a basic prototype. Complete as much as technically possible
without paid services. Do not deploy until the owner gives permission.
```

Six main modules: Video Editor (up to 4K 60 FPS), Photo Editor (4K and original resolution),
Quality Enhancer (video and image), Templates (20 video + 20 photo), Audio Studio (music, voice,
subtitles), Toolbox (24 tools). Free, no watermark, no ads, no subscription. 4K, local AI and advanced
processing depend on device capability.
