// Creates the synthetic QA media once (needs ffmpeg). Files go to tests/qa/out/media.
//  sync10s.mp4   10 s, 1280x720, 30 fps, H.264 + AAC. Every whole second: a white flash (1 frame)
//                and a 50 ms 1 kHz beep at the same instant (sync markers). Silent/dark otherwise.
//  alpha.png     800x600 RGBA: transparent background, opaque red box in the middle.
//  portrait.jpg  1080x1920 portrait test picture.
//  corrupt.mp4   random bytes with an .mp4 name.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

module.exports = async () => {
  const dir = path.join(__dirname, 'out', 'media');
  fs.mkdirSync(dir, { recursive: true });
  const f = (n) => path.join(dir, n);
  const ff = (args) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...args]);
  try { execFileSync('ffmpeg', ['-version']); } catch { console.warn('[qa] ffmpeg not found: media tests will be SKIPPED'); return; }
  if (!fs.existsSync(f('sync10s.mp4'))) {
    ff(['-f', 'lavfi', '-i', 'color=c=0x202040:s=1280x720:r=30:d=10',
      '-f', 'lavfi', '-i', 'sine=f=1000:sample_rate=48000:d=10',
      '-filter_complex', "[0:v]drawbox=x=0:y=0:w=iw:h=ih:c=white:t=fill:enable='lt(mod(n\\,30)\\,1)',format=yuv420p[v];[1:a]volume=0:enable='gte(mod(t\\,1)\\,0.05)'[a]",
      '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-g', '30', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', f('sync10s.mp4')]);
  }
  if (!fs.existsSync(f('alpha.png')) || fs.statSync(f('alpha.png')).size < 100) {
    ff(['-f', 'lavfi', '-i', "color=c=red:s=800x600,format=rgba,geq=r='255':g='0':b='0':a='if(between(X,200,599)*between(Y,150,449),255,0)'", '-frames:v', '1', f('alpha.png')]);
  }
  if (!fs.existsSync(f('portrait.jpg'))) {
    ff(['-f', 'lavfi', '-i', 'testsrc2=s=1080x1920', '-frames:v', '1', '-q:v', '3', f('portrait.jpg')]);
  }
  if (!fs.existsSync(f('corrupt.mp4'))) fs.writeFileSync(f('corrupt.mp4'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 7919) % 256)));
};
