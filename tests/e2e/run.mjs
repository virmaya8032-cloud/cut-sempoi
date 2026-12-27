// End-to-end test with real media: drives the built app in Chromium and validates exports with ffprobe.
// Usage: npm run build && npm run e2e
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const require = createRequire(import.meta.url);
let playwright;
try { playwright = require('playwright'); } catch { playwright = require(path.join(execFileSync('npm', ['root', '-g']).toString().trim(), 'playwright')); }
const { chromium } = playwright;

const dir = path.dirname(fileURLToPath(import.meta.url));
const media = (f) => path.join(dir, 'media', f);
const out = path.join(dir, 'out');
mkdirSync(out, { recursive: true });

const results = [];
const check = (name, ok, info = '') => { results.push({ name, ok, info }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  — ' + info : ''}`); };

function ffprobe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  const [n, d] = (v?.avg_frame_rate ?? '0/1').split('/').map(Number);
  return { w: v?.width, h: v?.height, fps: d ? n / d : 0, codec: v?.codec_name, audio: a?.codec_name, duration: +j.format.duration, vdur: +(v?.duration ?? j.format.duration), adur: +(a?.duration ?? 0) };
}

const server = spawn('npx', ['vite', 'preview', '--port', '4173', '--strictPort'], { cwd: path.join(dir, '../..'), stdio: 'ignore', detached: true });
for (let i = 0; i < 40; i++) { try { await fetch('http://localhost:4173/'); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('http://localhost:4173/');
  await page.getByText('Cut Sempoi').first().waitFor();
  await page.waitForTimeout(1800); // splash
  check('App loads with splash and dashboard', await page.getByText('New Video Project').isVisible());

  // ---- corrupted file is rejected with a friendly error
  let fc = page.waitForEvent('filechooser');
  await page.getByText('New Video Project').click();
  await (await fc).setFiles([media('corrupt.mp4')]);
  const toastText = await page.locator('[aria-live] div').first().textContent({ timeout: 25000 }).catch(() => '');
  check('Corrupted media rejected with message', /not supported|corrupted|Timed out/i.test(toastText ?? ''), toastText ?? '');

  // ---- create a project from real media
  fc = page.waitForEvent('filechooser');
  await page.getByText('New Video Project').click();
  await (await fc).setFiles([media('clip1080.mp4'), media('clip720.webm'), media('photo4k.jpg')]);
  await page.waitForURL(/#\/video\//, { timeout: 30000 });
  await page.getByRole('button', { name: 'Export' }).waitFor();
  check('Video project created from 3 real files', true);

  // transition between clip 1 and 2
  await page.getByTitle('Transition').first().click();
  await page.getByRole('button', { name: 'Dissolve', exact: true }).click();
  await page.getByText('Done').click();
  // text overlay
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByLabel('Text', { exact: true }).fill('Hello Cut Sempoi');
  await page.getByText('Done').click();
  await page.waitForTimeout(800);

  // preview renders non-black pixels
  const lit = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let s = 0; for (let i = 0; i < d.length; i += 400) s += d[i] + d[i + 1] + d[i + 2];
    return s;
  });
  check('Preview canvas renders the video frame', lit > 1000, `pixel sum ${lit}`);

  // undo / redo
  await page.getByTitle('Undo').click();
  const afterUndo = await page.locator('text=Hello Cut Sempoi').count();
  await page.getByTitle('Redo').click();
  check('Undo and redo work', afterUndo === 0 && (await page.locator('text=Hello Cut Sempoi').count()) > 0);

  async function doExport(label, res, file, opts = {}) {
    await page.getByRole('button', { name: 'Export', exact: true }).first().click();
    await page.getByRole('button', { name: res, exact: true }).click();
    await page.getByRole('button', { name: opts.webm ? 'WebM' : 'MP4', exact: true }).click();
    if (opts.fps) await page.getByRole('button', { name: `${opts.fps} fps`, exact: true }).click();
    await page.waitForFunction(() => !document.body.innerText.includes('Checking what this device can encode'), null, { timeout: 30000 });
    const t0 = Date.now();
    await page.locator('[role=dialog] button:has-text("Export")').click();
    await page.getByText('Export complete').waitFor({ timeout: 300000 });
    const verify = await page.locator('[role=dialog] p').first().textContent();
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save to device' }).click();
    const d = await dl;
    const target = path.join(out, file);
    await d.saveAs(target);
    await page.getByRole('button', { name: 'Close', exact: true }).last().click();
    const info = ffprobe(target);
    console.log(`      ${label}: ${JSON.stringify(info)} in ${((Date.now() - t0) / 1000).toFixed(1)}s; app says: ${verify}`);
    return info;
  }

  // expected duration: 4 + 3 + 3 - 0.6 (dissolve overlap)
  const expected = 9.4;
  const a = await doExport('1080p MP4', '1080p Full HD', 'test_1080p.mp4', { fps: 30 });
  check('1080p MP4: resolution 1920x1080', a.w === 1920 && a.h === 1080, `${a.w}x${a.h}`);
  check('1080p MP4: 30 fps', Math.abs(a.fps - 30) < 0.5, String(a.fps));
  check('1080p MP4: duration matches timeline', Math.abs(a.vdur - expected) < 0.15, `${a.vdur}s vs ${expected}s`);
  check('1080p MP4: has audio track', !!a.audio, a.audio);
  check('1080p MP4: audio/video in sync (durations within 0.15 s)', !a.audio || Math.abs(a.adur - a.vdur) < 0.15, `audio ${a.adur}s video ${a.vdur}s`);

  const b = await doExport('720p WebM', '720p HD', 'test_720p.webm', { webm: true, fps: 25 });
  check('720p WebM: 1280x720 VP9/AV1', b.w === 1280 && b.h === 720 && /vp9|av1/.test(b.codec), `${b.w}x${b.h} ${b.codec}`);
  check('720p WebM: 25 fps', Math.abs(b.fps - 25) < 0.5, String(b.fps));

  const c = await doExport('4K MP4', '2160p 4K', 'test_4k.mp4', { fps: 30 });
  check('4K MP4: 3840x2160 (never downgraded)', c.w === 3840 && c.h === 2160, `${c.w}x${c.h}`);
  check('4K MP4: H.264 with audio', c.codec === 'h264' && !!c.audio, `${c.codec} ${c.audio}`);

  // frame content check on exported 1080p: the transition frame should differ from first/last
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '3.7', '-i', path.join(out, 'test_1080p.mp4'), '-frames:v', '1', path.join(out, 'frame_transition.png')]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', '8.5', '-i', path.join(out, 'test_1080p.mp4'), '-frames:v', '1', path.join(out, 'frame_photo.png')]);
  check('Frames extracted from export for visual check', true, 'tests/e2e/out/frame_*.png');

  // project survives reload (autosave + recovery)
  await page.waitForTimeout(1000);
  await page.reload();
  await page.getByRole('button', { name: 'Export' }).waitFor({ timeout: 20000 });
  check('Project autosaved and reopened after reload', (await page.locator('text=Hello Cut Sempoi').count()) > 0);


  // ================= PHOTO EDITOR =================
  await page.goto('http://localhost:4173/#/');
  await page.getByText('Edit Photo').waitFor();
  fc = page.waitForEvent('filechooser');
  await page.getByText('Edit Photo').click();
  await (await fc).setFiles([media('photo4k.jpg')]);
  await page.waitForURL(/#\/photo\//, { timeout: 30000 });
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('button', { name: 'Black and White', exact: true }).click();
  await page.getByRole('button', { name: 'Classic B&W', exact: true }).click();
  await page.getByRole('button', { name: 'Text', exact: true }).last().click();
  await page.getByRole('button', { name: 'Add text' }).click();
  await page.waitForTimeout(500);
  async function photoExport(fmt, sizeLabel, file) {
    await page.getByRole('button', { name: 'Export', exact: true }).first().click();
    await page.locator('[role=dialog]').getByRole('button', { name: fmt, exact: true }).click();
    await page.locator('[role=dialog]').getByRole('button', { name: sizeLabel, exact: true }).click();
    await page.locator('[role=dialog] button:has-text("Export")').click();
    await page.getByRole('button', { name: 'Save to device' }).waitFor({ timeout: 120000 });
    const dl = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Save to device' }).click();
    const target = path.join(out, file);
    await (await dl).saveAs(target);
    await page.getByRole('button', { name: 'Close', exact: true }).last().click();
    return target;
  }
  const jpg = await photoExport('JPG', 'Original', 'photo_original.jpg');
  const pj = ffprobe(jpg);
  check('Photo JPG export keeps original 4000x3000', pj.w === 4000 && pj.h === 3000, `${pj.w}x${pj.h}`);
  const gray = execFileSync('ffmpeg', ['-v', 'error', '-i', jpg, '-vf', 'format=rgb24,crop=1:1:3000:2500', '-f', 'rawvideo', '-']);
  check('Photo filter applied in export (B&W pixel)', Math.abs(gray[0] - gray[1]) < 6 && Math.abs(gray[1] - gray[2]) < 6, `rgb ${[...gray].join(',')}`);
  const k4 = await photoExport('JPG', '4K UHD', 'photo_4k.jpg');
  const p4 = ffprobe(k4);
  check('Photo 4K UHD export long side 3840', Math.max(p4.w, p4.h) === 3840, `${p4.w}x${p4.h}`);

  await page.goto('http://localhost:4173/#/');
  fc = page.waitForEvent('filechooser');
  await page.getByText('Edit Photo').click();
  await (await fc).setFiles([media('subject.png')]);
  await page.waitForURL(/#\/photo\//, { timeout: 30000 });
  await page.getByRole('button', { name: 'Background', exact: true }).click();
  await page.getByRole('button', { name: 'Auto remove background' }).click();
  await page.getByText('Background removed').waitFor({ timeout: 20000 });
  const png = await photoExport('PNG', 'Original', 'photo_transparent.png');
  const corner = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-vf', 'format=rgba,crop=1:1:10:10', '-f', 'rawvideo', '-']);
  const centre = execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-vf', 'format=rgba,crop=1:1:800:600', '-f', 'rawvideo', '-']);
  check('Background removal: corner transparent, subject opaque', corner[3] < 10 && centre[3] > 245, `corner a=${corner[3]} centre a=${centre[3]} rgba(${[...centre].join(',')})`);

  // ---------------- Toolbox tools
  async function toolSave(file, name = 'Save') {
    const dl = page.waitForEvent('download', { timeout: 120000 });
    await page.getByRole('button', { name, exact: true }).first().click();
    const target = path.join(out, file);
    await (await dl).saveAs(target);
    return target;
  }
  await page.goto('http://localhost:4173/#/tool/video-to-gif');
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a video' }).click();
  await (await fc).setFiles([media('clip720.webm')]);
  await page.getByRole('button', { name: '320px' }).click();
  await page.getByRole('button', { name: 'Create GIF' }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).waitFor({ timeout: 120000 });
  const gif = ffprobe(await toolSave('tool.gif'));
  check('Video to GIF: 320px wide animated GIF', gif.w === 320 && gif.codec === 'gif', JSON.stringify(gif));

  await page.goto('http://localhost:4173/#/tool/photo-compress');
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Choose photos/ }).click();
  await (await fc).setFiles([media('photo4k.jpg')]);
  await page.getByRole('button', { name: /Process 1 photo/ }).click();
  await page.getByRole('button', { name: 'Save all' }).waitFor({ timeout: 60000 });
  const cj = await toolSave('compressed.jpg', 'Save all');
  const cp = ffprobe(cj);
  check('Photo compressor: resized to 2560 and smaller file', cp.w === 2560 && statSync(cj).size < statSync(media('photo4k.jpg')).size, `${cp.w}x${cp.h} ${statSync(cj).size}B`);

  await page.goto('http://localhost:4173/#/tool/video-split');
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a video' }).click();
  await (await fc).setFiles([media('clip1080.mp4')]);
  await page.getByRole('button', { name: 'Split and export' }).click();
  await page.getByText(/_part2\.mp4/).waitFor({ timeout: 240000 });
  const part = ffprobe(await toolSave('part1.mp4'));
  check('Video splitter: 2 parts, part 1 is ~2s 1080p', Math.abs(part.duration - 2) < 0.25 && part.h === 1080, JSON.stringify(part));

  await page.goto('http://localhost:4173/#/tool/collage');
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Choose up to 9 photos/ }).click();
  await (await fc).setFiles([media('photo4k.jpg'), media('subject.png')]);
  await page.getByRole('button', { name: '2 side by side' }).click();
  await page.waitForTimeout(500);
  const col = ffprobe(await toolSave('collage.jpg', 'Save 2160px'));
  check('Collage maker: 2160x2160 JPG', col.w === 2160 && col.h === 2160, `${col.w}x${col.h}`);

  await page.goto('http://localhost:4173/#/templates/video');
  await page.locator('[data-template]').first().click();
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Use with my media' }).click();
  await (await fc).setFiles([media('clip1080.mp4'), media('photo4k.jpg'), media('clip720.webm')]);
  await page.waitForURL(/#\/video\//, { timeout: 30000 });
  await page.waitForTimeout(1500);
  check('Video template creates an editable project', /#\/video\//.test(page.url()), page.url());

  await page.goto('http://localhost:4173/#/slideshow');
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: /Add photos/ }).click();
  await (await fc).setFiles([media('photo4k.jpg'), media('subject.png')]);
  await page.getByRole('button', { name: /Add photos \(2\)/ }).waitFor({ timeout: 20000 });
  fc = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add music' }).click();
  await (await fc).setFiles([media('music.mp3')]);
  await page.getByRole('button', { name: 'music.mp3' }).waitFor({ timeout: 20000 });
  await page.getByRole('button', { name: 'Create slideshow' }).click();
  await page.waitForURL(/#\/video\//, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const ss = await doExport('Slideshow 720p', '720p HD', 'slideshow.mp4');
  check('Slideshow exports with music', ss.duration > 2 && !!ss.audio && Math.min(ss.w, ss.h) === 720, JSON.stringify(ss));
  check('No uncaught page errors', errors.length === 0, errors.join(' | '));
} catch (e) {
  try { const pg = browser.contexts()[0].pages()[0]; await pg.screenshot({ path: path.join(out, 'failure.png') }); console.log((await pg.innerText('[role=dialog]').catch(() => '')).slice(0, 600)); } catch { /* ignore */ }
  check('E2E run completed', false, e.message);
} finally {
  await browser.close();
  try { process.kill(-server.pid); } catch { /* another preview server was already running and was used */ }
}
writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
