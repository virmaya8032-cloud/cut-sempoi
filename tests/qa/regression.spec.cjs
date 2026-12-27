// Regression tests for the QA findings (Arahan-Claude.md): navigation/Back origin, modal focus,
// Bahasa Melayu, storage states, 320px / 200% zoom layout, slider labels and real-media flows.
// Each test runs in its own clean browser context. Local server only.
const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const base = process.env.CUT_URL;
if (!base || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) throw Error('Set CUT_URL to a local server');
const MEDIA = path.join(__dirname, 'out', 'media');
const OUT = path.join(__dirname, 'out', 'files');
fs.mkdirSync(OUT, { recursive: true });
const hasFfmpeg = (() => { try { execFileSync('ffprobe', ['-version']); return fs.existsSync(path.join(MEDIA, 'sync10s.mp4')); } catch { return false; } })();

const TOOLS = [
  'Video Compressor', 'Video Converter', 'Video to Audio (WAV)', 'Video to GIF', 'Image to Video', 'Video Resizer', 'Video Merger',
  'Video Splitter', 'Audio Cutter', 'Frame Extractor', 'Video Speed Changer', 'Video Blur Editor', 'Video Metadata Viewer',
  'Photo Compressor', 'Photo Converter', 'Photo Resizer', 'Photo Collage Maker', 'Background Remover', 'Image to PNG', 'HEIC to JPG',
  'JPG to PNG', 'Photo Quality Enhancer', 'Video Quality Enhancer', '4K Upscaler',
];
const TOOL_IDS = {
  'Video Compressor': 'video-compress', 'Video Converter': 'video-convert', 'Video to Audio (WAV)': 'video-to-audio', 'Video to GIF': 'video-to-gif',
  'Image to Video': 'image-to-video', 'Video Resizer': 'video-resize', 'Video Merger': 'video-merge', 'Video Splitter': 'video-split',
  'Audio Cutter': 'audio-cut', 'Frame Extractor': 'frame-extract', 'Video Speed Changer': 'video-speed', 'Video Blur Editor': 'video-blur',
  'Video Metadata Viewer': 'video-meta', 'Photo Compressor': 'photo-compress', 'Photo Converter': 'photo-convert', 'Photo Resizer': 'photo-resize',
  'Photo Collage Maker': 'collage', 'Background Remover': 'bg-remove', 'Image to PNG': 'image-to-png', 'HEIC to JPG': 'heic-to-jpg',
  'JPG to PNG': 'jpg-to-png', 'Photo Quality Enhancer': 'photo-enhance', 'Video Quality Enhancer': 'video-enhance', '4K Upscaler': 'upscale-4k',
};
// Home "Quick Tools" shortcuts that open a toolbox tool: label -> tool page title
const HOME_SHORTCUTS = {
  Compress: 'Video Compressor', Convert: 'Video Converter', 'Remove BG': 'Background Remover',
  'Video → Audio': 'Video to Audio (WAV)', 'Video → GIF': 'Video to GIF', Collage: 'Photo Collage Maker',
  '4K Enhancer': '4K Quality Enhancer', Slideshow: 'Photo Slideshow',
};

test.describe.configure({ mode: 'parallel' });

// ---------------------------------------------------------------- helpers
const btn = (page, name) => page.getByRole('button', { name, exact: true });
const h1 = (page, name) => page.getByRole('heading', { name, exact: true, level: 1 });

async function openApp(page, { lang, hash = '' } = {}) {
  if (lang) await page.addInitScript((l) => localStorage.setItem('cs-lang', l), lang);
  await page.goto(base + '/' + hash);
  // wait for the splash to go away (no fixed sleeps)
  await expect(page.getByRole('img', { name: 'Cut Sempoi logo' })).toBeHidden({ timeout: 15000 });
}
function observe(info, id, target, observed, expected) {
  return info.attach('observation', { body: JSON.stringify({ id, size: info.project.use?.viewport ? `${info.project.use.viewport.width}x${info.project.use.viewport.height}` : '1280x720', target, expected, observed }), contentType: 'application/json' });
}
const focusInfo = (page) => page.evaluate(() => {
  const a = document.activeElement;
  const dlg = document.querySelector('[role=dialog]');
  return { inDialog: !!dlg && dlg.contains(a), label: a?.getAttribute('aria-label') || a?.textContent?.trim().slice(0, 40) || a?.tagName, tag: a?.tagName };
});
async function pick(page, trigger, files) {
  const fc = page.waitForEvent('filechooser');
  await trigger();
  await (await fc).setFiles(files.map((f) => path.join(MEDIA, f)));
}
function rects(page, sel) { return page.locator(sel).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; })); }
const overlap = (a, b) => a.x < b.r - 0.5 && b.x < a.r - 0.5 && a.y < b.b - 0.5 && b.y < a.b - 0.5;
function idbCount(page, store) {
  return page.evaluate((s) => new Promise((res, rej) => {
    const rq = indexedDB.open('cut-sempoi'); rq.onerror = () => rej(rq.error);
    rq.onsuccess = () => { const d = rq.result; const t = d.transaction(s).objectStore(s).count(); t.onsuccess = () => { res(t.result); d.close(); }; };
  }), store);
}
function idbProjects(page) {
  return page.evaluate(() => new Promise((res) => {
    const rq = indexedDB.open('cut-sempoi');
    rq.onsuccess = () => { const d = rq.result; const t = d.transaction('projects').objectStore('projects').getAll(); t.onsuccess = () => { res(t.result); d.close(); }; };
  }));
}
function ffprobe(file) {
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]).toString());
  const v = j.streams.find((s) => s.codec_type === 'video');
  const a = j.streams.find((s) => s.codec_type === 'audio');
  return { w: v?.width, h: v?.height, codec: v?.codec_name, pix: v?.pix_fmt, audio: a?.codec_name, duration: +j.format.duration };
}
/** White-flash times (video) and beep onset times (audio) of a file: the sync markers. */
function syncMarkers(file) {
  const vs = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-', '-f', 'null', '-']).toString();
  const flashes = []; let t = 0;
  for (const line of vs.split('\n')) {
    const m = line.match(/pts_time:([\d.]+)/); if (m) t = +m[1];
    const y = line.match(/YAVG=([\d.]+)/); if (y && +y[1] > 128 && (!flashes.length || t - flashes[flashes.length - 1] > 0.5)) flashes.push(t);
  }
  const as = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-af', 'asetnsamples=n=240,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-', '-f', 'null', '-']).toString();
  const beeps = []; t = 0;
  for (const line of as.split('\n')) {
    const m = line.match(/pts_time:([\d.]+)/); if (m) t = +m[1];
    const r = line.match(/RMS_level=(-?[\d.]+|-inf)/); if (r && r[1] !== '-inf' && +r[1] > -30 && (!beeps.length || t - beeps[beeps.length - 1] > 0.5)) beeps.push(t);
  }
  return { flashes, beeps };
}

// ---------------------------------------------------------------- A. Back keeps the origin
for (const name of TOOLS) {
  test(`NAV-TB ${name}: Toolbox → tool → Back/Forward/reload`, async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await openApp(page);
      await btn(page, 'All 24 ›').click();
      await expect(h1(page, 'Editing Toolbox')).toBeVisible();
      await btn(page, name).click();
      await expect(h1(page, name)).toBeVisible();
      await btn(page, 'Back').click(); // app Back
      await expect(h1(page, 'Editing Toolbox')).toBeVisible();
      await page.goForward(); // browser Forward
      await expect(h1(page, name)).toBeVisible();
      await page.reload(); // reload keeps the in-app history
      await expect(h1(page, name)).toBeVisible();
      await btn(page, 'Back').click();
      await expect(h1(page, 'Editing Toolbox')).toBeVisible();
      await page.goBack(); // browser Back from Toolbox goes Home
      await expect(h1(page, 'Cut Sempoi')).toBeVisible();
      observed = 'Toolbox→tool→Back=Toolbox, Forward=tool, reload+Back=Toolbox, browser Back=Home';
    } finally { await observe(info, `NAV-TB-${TOOL_IDS[name]}`, name, observed, 'Back returns to Editing Toolbox'); }
  });

  test(`NAV-DL ${name}: direct link → Back goes to Toolbox, never leaves the app`, async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await openApp(page, { hash: `#/tool/${TOOL_IDS[name]}` });
      await expect(h1(page, name)).toBeVisible();
      const len0 = await page.evaluate(() => history.length);
      await btn(page, 'Back').click();
      await expect(h1(page, 'Editing Toolbox')).toBeVisible();
      await btn(page, 'Back').click();
      await expect(h1(page, 'Cut Sempoi')).toBeVisible();
      expect(new URL(page.url()).origin).toBe(new URL(base).origin);
      expect(await page.evaluate(() => history.length)).toBe(len0); // replaced, no history loop
      observed = 'direct link: Back=Toolbox, Back=Home, history not grown';
    } finally { await observe(info, `NAV-DL-${TOOL_IDS[name]}`, name, observed, 'Toolbox then Home, stays in app'); }
  });
}

for (const [label, title] of Object.entries(HOME_SHORTCUTS)) {
  test(`NAV-HOME ${label}: Home shortcut → Back returns Home`, async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await openApp(page);
      await btn(page, label).click();
      await expect(h1(page, title)).toBeVisible();
      await btn(page, 'Back').click();
      await expect(h1(page, 'Cut Sempoi')).toBeVisible();
      await page.goForward();
      await expect(h1(page, title)).toBeVisible();
      await page.goBack();
      await expect(h1(page, 'Cut Sempoi')).toBeVisible();
      observed = 'Home';
    } finally { await observe(info, `NAV-HOME-${label}`, title, observed, 'Cut Sempoi (Home)'); }
  });
}

test('NAV-SCROLL Home scroll position is restored after Back', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    await btn(page, 'Collage').scrollIntoViewIfNeeded();
    await page.evaluate(() => window.scrollBy(0, 120));
    const y0 = await page.evaluate(() => window.scrollY);
    expect(y0).toBeGreaterThan(100);
    await btn(page, 'Collage').click();
    await expect(h1(page, 'Photo Collage Maker')).toBeVisible();
    expect(await page.evaluate(() => window.scrollY)).toBe(0); // new page starts at the top
    await btn(page, 'Back').click();
    await expect(h1(page, 'Cut Sempoi')).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(y0 - 6);
    const y1 = await page.evaluate(() => window.scrollY);
    expect(Math.abs(y1 - y0)).toBeLessThan(6);
    observed = `scrollY before ${y0}, after Back ${y1}`;
  } finally { await observe(info, 'NAV-SCROLL', 'Home scroll', observed, 'same scroll position'); }
});

// ---------------------------------------------------------------- B. Modal focus
test('DLG-TAB Create: Tab and Shift+Tab stay inside the dialog', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await openApp(page);
    await btn(page, 'Create').click();
    const dialog = page.getByRole('dialog', { name: 'Create' });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect((await focusInfo(page)).inDialog).toBe(true); // focus moved in on open
    const seen = new Set();
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); const f = await focusInfo(page); expect(f.inDialog, `Tab #${i + 1} → ${f.label}`).toBe(true); seen.add(f.label); }
    for (let i = 0; i < 12; i++) { await page.keyboard.press('Shift+Tab'); const f = await focusInfo(page); expect(f.inDialog, `Shift+Tab #${i + 1} → ${f.label}`).toBe(true); }
    expect(seen.size).toBe(5); // Close + 4 choices, cycling
    expect(await page.evaluate(() => document.getElementById('root').inert)).toBe(true);
    observed = `focus cycled within: ${[...seen].join(' | ')}`;
  } finally { await observe(info, 'DLG-TAB', 'Create', observed, 'focus never leaves the dialog'); }
});

for (const key of ['Enter', 'Space']) {
  test(`DLG-KEY Create opened with ${key}, closed with Escape, focus returns to Create`, async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await openApp(page);
      await btn(page, 'Create').focus();
      await page.keyboard.press(key);
      await expect(page.getByRole('dialog', { name: 'Create' })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const f = await focusInfo(page);
      expect(f.label).toBe('Create');
      expect(await page.evaluate(() => document.getElementById('root').inert)).toBe(false);
      observed = `focus on ${f.label}`;
    } finally { await observe(info, `DLG-KEY-${key}`, 'Create', observed, 'focus back on Create'); }
  });
}

test('DLG-REPEAT Create opened 6 times (Close button / Escape / backdrop)', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await openApp(page);
    for (let i = 0; i < 6; i++) {
      await btn(page, 'Create').click();
      await expect(page.getByRole('dialog')).toHaveCount(1);
      if (i % 3 === 0) await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
      else if (i % 3 === 1) await page.keyboard.press('Escape');
      else await page.mouse.click(5, 5); // backdrop
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect((await focusInfo(page)).label).toBe('Create');
    }
    observed = 'opened/closed 6x, one dialog at a time, focus restored each time';
  } finally { await observe(info, 'DLG-REPEAT', 'Create', observed, 'stable'); }
});

test('DLG-BEHIND Exports behind the open dialog cannot be activated', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await openApp(page);
    await btn(page, 'Create').click();
    await expect(page.getByRole('dialog', { name: 'Create' })).toBeVisible();
    // Keyboard: Exports is not reachable (inert); accessibility tree hides it.
    const exportsBtn = page.locator('nav button', { hasText: 'Exports' });
    expect(await exportsBtn.evaluate((el) => !!el.closest('[inert]'))).toBe(true);
    expect(await exportsBtn.evaluate((el) => { el.focus(); return document.activeElement === el; })).toBe(false);
    for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); expect((await focusInfo(page)).label).not.toBe('Exports'); }
    // Pointer: a tap where Exports sits hits the backdrop, not the button.
    const box = await page.locator('nav button', { hasText: 'Exports' }).boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(page.url()).not.toContain('#/exports');
    // Programmatic: focus() on an inert button is refused.
    observed = 'Exports not focusable/clickable while dialog open';
  } finally { await observe(info, 'DLG-BEHIND', 'Exports', observed, 'not activated'); }
});

test('DLG-NEWPAGE Create → Slideshow puts focus on the new page heading', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await openApp(page);
    await btn(page, 'Create').click();
    await page.getByRole('dialog').getByRole('button', { name: 'Slideshow' }).click();
    await expect(h1(page, 'Photo Slideshow')).toBeVisible();
    await expect.poll(async () => (await focusInfo(page)).label).toBe('Photo Slideshow');
    observed = 'focus on h1 Photo Slideshow';
  } finally { await observe(info, 'DLG-NEWPAGE', 'Create', observed, 'focus on new page h1'); }
});

test('DLG-CONFIRM Escape on the delete confirmation cancels it; project kept', async ({ page }, info) => {
  test.skip(!hasFfmpeg, 'needs QA media');
  let observed = 'Incomplete';
  try {
    await openApp(page);
    // Make a project to have a menu: import the portrait photo.
    await pick(page, () => page.getByText('Edit Photo').first().click(), ['portrait.jpg']);
    await page.waitForURL(/#\/photo\//);
    await btn(page, 'Back').click();
    await expect(h1(page, 'Cut Sempoi')).toBeVisible();
    await btn(page, 'Project options').first().click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('dialog', { name: 'Delete project?' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await idbCount(page, 'projects')).toBe(1); // Escape never deletes
    observed = 'Escape closed the confirm only; project kept';
  } finally { await observe(info, 'DLG-CONFIRM', 'Delete confirm', observed, 'top dialog only, project intact'); }
});

// ---------------------------------------------------------------- Bahasa Melayu
test('I18N-MS Bahasa Melayu covers Home, nav, dialog, storage, settings and persists after reload', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await openApp(page);
    await btn(page, 'Settings').click();
    await btn(page, 'Bahasa Melayu').click();
    await page.reload();
    await expect(h1(page, 'Tetapan')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.lang)).toBe('ms');
    for (const s of ['Bahasa', 'Storan', 'Privasi', 'Perihal', 'Peranti ini', 'Laporan ralat', 'Hak cipta terpelihara.']) await expect(page.getByText(s, { exact: false }).first()).toBeVisible();
    await expect(page.getByText('0 projek · 0 eksport')).toBeVisible();
    await btn(page, 'Kembali').click();
    await expect(h1(page, 'Cut Sempoi')).toBeVisible();
    for (const s of ['Templat Popular', 'Alat Pantas', 'Sambung Menyunting', 'Projek Video Baharu', 'Hingga 4K · 60 fps', 'Resolusi penuh', 'Storan digunakan']) await expect(page.getByText(s, { exact: false }).first()).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navigasi utama' })).toBeVisible();
    for (const s of ['Utama', 'Templat', 'Eksport', 'Tetapan', 'Cipta']) await expect(btn(page, s)).toBeVisible();
    await btn(page, 'Cipta').click();
    const d = page.getByRole('dialog', { name: 'Cipta' });
    await expect(d).toBeVisible();
    for (const s of ['Video Baharu', 'Sunting Foto', 'Tayangan Slaid', 'Daripada Templat', 'Tutup']) await expect(d.getByRole('button', { name: s })).toBeVisible();
    await page.keyboard.press('Escape');
    await btn(page, 'Semua 24 ›').click();
    await expect(h1(page, 'Kotak Alat')).toBeVisible();
    await expect(btn(page, 'Pemampat Video')).toBeVisible();
    // English text that must not remain on Home
    await btn(page, 'Kembali').click();
    const body = await page.locator('#root').innerText();
    for (const en of ['Quick Tools', 'Trending Templates', 'Continue Editing', 'Storage used', 'All rights reserved', 'Full resolution']) expect(body).not.toContain(en);
    observed = 'lang=ms after reload; Home/nav/Create/Toolbox/Settings in Malay';
  } finally { await observe(info, 'I18N-MS', 'Bahasa Melayu', observed, 'all Malay, persisted'); }
});

test('I18N-ERR error message is shown in Malay (corrupt file)', async ({ page }, info) => {
  test.skip(!hasFfmpeg, 'needs QA media');
  let observed = 'Incomplete';
  try {
    await openApp(page, { lang: 'ms' });
    await pick(page, () => page.getByText('Projek Video Baharu').click(), ['corrupt.mp4']);
    const toast = page.locator('[aria-live] div').first();
    await expect(toast).toBeVisible({ timeout: 40000 });
    observed = await toast.innerText();
    expect(observed).toMatch(/tidak disokong|rosak|bukan fail media/);
    expect(page.url()).not.toContain('#/video/');
  } finally { await observe(info, 'I18N-ERR', 'corrupt file toast', observed, 'Malay error, no project created'); }
});

test('I18N-EN English is the default', async ({ page }, info) => {
  await openApp(page);
  expect(await page.evaluate(() => document.documentElement.lang)).toBe('en');
  await expect(page.getByText('Quick Tools')).toBeVisible();
  await observe(info, 'I18N-EN', 'default language', 'en', 'en');
});

// ---------------------------------------------------------------- storage states
const storageCases = {
  loading: `const o = navigator.storage.estimate.bind(navigator.storage); navigator.storage.estimate = () => new Promise((r) => setTimeout(() => r(o()), 2500));`,
  failed: `navigator.storage.estimate = () => Promise.reject(new Error('blocked'));`,
  unavailable: `Object.defineProperty(StorageManager.prototype, 'estimate', { value: undefined });`,
};
for (const [kind, script] of Object.entries(storageCases)) {
  test(`STO-${kind} storage card shows the "${kind}" state, never a fake 0 B`, async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await page.addInitScript(script);
      await openApp(page);
      const st = page.getByTestId('storage-status');
      if (kind === 'loading') {
        await expect(st).toHaveAttribute('data-status', 'loading');
        await expect(st).toHaveText('Calculating storage…');
        await expect(st).toHaveAttribute('data-status', 'ready', { timeout: 10000 });
        await expect(st).not.toContainText('Calculating');
      } else {
        await expect(st).toHaveAttribute('data-status', kind);
        await expect(st).toContainText('not available');
        await expect(st).not.toContainText('0 B');
      }
      observed = `${await st.getAttribute('data-status')}: ${await st.innerText()}`;
    } finally { await observe(info, `STO-${kind}`, 'Storage card', observed, kind); }
  });
}

// ---------------------------------------------------------------- layout at 320px and 200% zoom
// 200% browser zoom on a 320px phone = 160 CSS px wide; on 1366x768 = 683x384.
for (const [vw, vh, label] of [[320, 640, '320px'], [160, 320, '320px@200%'], [683, 384, '1366@200%']]) {
  for (const lang of ['en', 'ms']) {
    test(`LAY ${label} ${lang}: hero + badge does not overlap text; nav does not cover the last element`, async ({ page }, info) => {
      let observed = 'Incomplete';
      try {
        await page.setViewportSize({ width: vw, height: vh });
        await openApp(page, { lang });
        const cards = page.locator('[data-hero]');
        await expect(cards).toHaveCount(2);
        for (let i = 0; i < 2; i++) {
          const card = cards.nth(i);
          const [plus] = await rects(card, '[data-hero-plus]');
          const texts = await card.locator('span.title-xl, [data-hero-sub]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, b: r.bottom, r: r.right }; }));
          for (const t of texts) expect(overlap(plus, t), `+ overlaps text in card ${i}: ${JSON.stringify({ plus, t })}`).toBe(false);
          const cr = await card.boundingBox();
          for (const t of texts) expect(t.r).toBeLessThanOrEqual(cr.x + cr.width + 0.5); // text stays inside the card
        }
        const sw = await page.evaluate(() => document.scrollingElement.scrollWidth);
        expect(sw, 'no horizontal scrolling').toBeLessThanOrEqual(vw + 1);
        // scroll to the very end: the last element must sit above the floating nav
        await page.evaluate(() => window.scrollTo(0, document.scrollingElement.scrollHeight));
        await expect.poll(() => page.evaluate(() => Math.ceil(window.scrollY + innerHeight) >= document.scrollingElement.scrollHeight - 1)).toBe(true);
        const last = await page.locator('footer p').last().boundingBox();
        const nav = await page.locator('nav').boundingBox();
        expect(last.y + last.height, 'footer covered by nav').toBeLessThanOrEqual(nav.y + 0.5);
        observed = `ok (scrollWidth ${sw})`;
      } finally { await observe(info, `LAY-${label}-${lang}`, 'Home layout', observed, 'no overlap'); }
    });
  }
}

test('LBL Photo Resizer shows the "Quality" label once, value shown separately', async ({ page }, info) => {
  let observed = 'Incomplete';
  try {
    await openApp(page, { hash: '#/tool/photo-resize' });
    await expect(h1(page, 'Photo Resizer')).toBeVisible();
    await btn(page, 'JPG').click();
    const labels = await page.locator('label span').allInnerTexts();
    const q = labels.filter((t) => /quality/i.test(t));
    observed = JSON.stringify(q);
    expect(q).toEqual(['Quality']);
    await expect(page.getByRole('slider')).toHaveAttribute('aria-valuetext', /^\d+$/);
  } finally { await observe(info, 'LBL-QUALITY', 'Photo Resizer', observed, '["Quality"]'); }
});

// ---------------------------------------------------------------- real media
test.describe('media', () => {
  test.skip(!hasFfmpeg, 'ffmpeg/ffprobe not available: media tests SKIPPED');
  test.setTimeout(240_000);

  async function exportVideo(page, file, { dbl = false } = {}) {
    await btn(page, 'Export').first().click();
    const d = page.getByRole('dialog', { name: 'Export video' });
    await d.getByRole('button', { name: '720p HD', exact: true }).click();
    await d.getByRole('button', { name: 'MP4', exact: true }).click();
    await expect(d.getByText('Checking what this device can encode')).toHaveCount(0, { timeout: 30000 });
    const go = d.getByRole('button', { name: 'Export', exact: true });
    if (dbl) await go.dblclick(); else await go.click();
    await expect(d.getByText('Export complete')).toBeVisible({ timeout: 180000 });
    const dl = page.waitForEvent('download');
    await d.getByRole('button', { name: 'Save to device' }).click();
    const target = path.join(OUT, file);
    await (await dl).saveAs(target);
    await d.getByRole('button', { name: 'Close', exact: true }).last().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    return target;
  }
  async function newProject(page) {
    await openApp(page);
    await pick(page, () => page.getByText('New Video Project').click(), ['sync10s.mp4']);
    await page.waitForURL(/#\/video\//, { timeout: 30000 });
    await expect(btn(page, 'Export')).toBeVisible();
    await expect(page.locator('[data-main-clip]')).toHaveCount(1);
  }
  const mainClips = (page) => page.locator('[data-main-clip]');

  test('MEDIA-TRIM import → trim 2–7 s → undo/redo → reload → export 720p: ffprobe + sync markers', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      // playhead to 2.0 s (Shift+→ = 10 frames at 30 fps), split; to 7.0 s, split
      await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
      for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('s');
      await expect(mainClips(page)).toHaveCount(2);
      for (let i = 0; i < 15; i++) await page.keyboard.press('Shift+ArrowRight');
      await page.keyboard.press('s');
      await expect(mainClips(page)).toHaveCount(3);
      // delete 0–2 s and 7–10 s
      await mainClips(page).nth(0).locator('> *').first().click();
      await page.keyboard.press('Delete');
      await expect(mainClips(page)).toHaveCount(2);
      await mainClips(page).nth(1).locator('> *').first().click();
      await page.keyboard.press('Delete');
      await expect(mainClips(page)).toHaveCount(1);
      // undo / redo
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(mainClips(page)).toHaveCount(2);
      await page.getByRole('button', { name: 'Redo' }).click();
      await expect(mainClips(page)).toHaveCount(1);
      // saved: wait for autosave in IndexedDB, then reopen
      await expect.poll(async () => { const c = (await idbProjects(page))[0]?.clips ?? []; return c.length === 1 ? +(c[0].out - c[0].in).toFixed(1) : -c.length; }, { timeout: 10000 }).toBe(5);
      await page.reload();
      await expect(btn(page, 'Export')).toBeVisible();
      await expect(mainClips(page)).toHaveCount(1);
      const file = await exportVideo(page, `trim_2-7_720p${info.repeatEachIndex || ''}.mp4`);
      const p = ffprobe(file);
      const m = syncMarkers(file);
      const pairs = m.flashes.map((f) => Math.min(...m.beeps.map((b) => Math.abs(b - f))));
      observed = JSON.stringify({ ...p, flashes: m.flashes.map((x) => +x.toFixed(3)), beeps: m.beeps.map((x) => +x.toFixed(3)), worstSyncOffset: +Math.max(...pairs).toFixed(3) });
      expect(p.w).toBe(1280); expect(p.h).toBe(720);
      expect(Math.abs(p.duration - 5)).toBeLessThan(0.2);
      expect(p.audio).toBeTruthy();
      expect(m.flashes.length).toBeGreaterThanOrEqual(4);
      expect(m.flashes.length).toBeLessThanOrEqual(6);
      expect(m.beeps.length).toBeGreaterThanOrEqual(4);
      expect(Math.max(...pairs), 'audio/video sync offset (s)').toBeLessThan(0.1);
      expect(m.flashes[0]).toBeLessThan(0.1); // source 2.0 s flash is now at 0 s
      expect(await idbCount(page, 'exports')).toBe(1);
    } finally { await observe(info, 'MEDIA-TRIM', 'sync10s.mp4 trim 2–7 s', observed, '1280x720, ~5 s, audio, markers in sync'); }
  });

  test('MEDIA-CANCEL cancel → retry, double-click export: one output only, project intact', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await btn(page, 'Export').first().click();
      const d = page.getByRole('dialog', { name: 'Export video' });
      await expect(d.getByText('Checking what this device can encode')).toHaveCount(0, { timeout: 30000 });
      await d.getByRole('button', { name: 'Export', exact: true }).click();
      await d.getByRole('button', { name: 'Cancel' }).click();
      await expect(page.getByText('Export cancelled')).toBeVisible();
      await expect(d.getByRole('button', { name: 'Export', exact: true })).toBeVisible(); // back to options
      expect(await idbCount(page, 'exports')).toBe(0);
      await d.getByRole('button', { name: 'Close', exact: true }).first().click();
      const file = await exportVideo(page, 'retry_dbl.mp4', { dbl: true });
      expect(ffprobe(file).w).toBe(1280);
      expect(await idbCount(page, 'exports')).toBe(1);
      expect((await idbProjects(page))[0].clips.length).toBe(1);
      observed = 'cancel → 0 outputs; retry with double-click → exactly 1 output';
    } finally { await observe(info, 'MEDIA-CANCEL', 'export cancel/retry/double-click', observed, '1 export, project intact'); }
  });

  test('MEDIA-QUOTA full storage gives a recoverable error; export works after space is freed', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await page.evaluate(() => { window.__est = navigator.storage.estimate.bind(navigator.storage); navigator.storage.estimate = async () => ({ usage: 1e9, quota: 1e9 + 1000 }); });
      await btn(page, 'Export').first().click();
      const d = page.getByRole('dialog', { name: 'Export video' });
      await expect(d.getByText('Checking what this device can encode')).toHaveCount(0, { timeout: 30000 });
      await d.getByRole('button', { name: 'Export', exact: true }).click();
      await expect(d.getByText(/Not enough free storage/)).toBeVisible();
      observed = await d.getByText(/Not enough free storage/).innerText();
      expect(await idbCount(page, 'exports')).toBe(0);
      await page.evaluate(() => { navigator.storage.estimate = window.__est; });
      await d.getByRole('button', { name: 'Try again' }).click();
      await expect(d.getByText('Export complete')).toBeVisible({ timeout: 180000 });
      expect(await idbCount(page, 'exports')).toBe(1);
      expect((await idbProjects(page))[0].clips.length).toBe(1);
      observed += ' → Try again succeeded';
    } finally { await observe(info, 'MEDIA-QUOTA', 'storage full', observed, 'clear error, retry works'); }
  });

  test('MEDIA-CODEC unavailable codec shows a clear message and blocks export; recovers when available', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await page.evaluate(() => { window.__isc = VideoEncoder.isConfigSupported; VideoEncoder.isConfigSupported = async (c) => ({ supported: false, config: c }); });
      await btn(page, 'Export').first().click();
      const d = page.getByRole('dialog', { name: 'Export video' });
      await expect(d.getByText(/cannot encode/)).toBeVisible({ timeout: 30000 });
      await expect(d.getByRole('button', { name: 'Export', exact: true })).toBeDisabled();
      observed = await d.getByText(/cannot encode/).innerText();
      await page.evaluate(() => { VideoEncoder.isConfigSupported = window.__isc; });
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const file = await exportVideo(page, 'codec_recovered.mp4');
      expect(ffprobe(file).codec).toBe('h264');
      observed += ' → export OK after codec available';
    } finally { await observe(info, 'MEDIA-CODEC', 'codec unavailable', observed, 'message, no crash, recoverable'); }
  });

  test('MEDIA-IMPORT editor opens without waiting for the copy; media still there after reload', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await expect(page.getByText('Saving media to this device')).toHaveCount(0, { timeout: 30000 }); // background copy finished
      await page.reload();
      await expect(btn(page, 'Export')).toBeVisible();
      await expect(mainClips(page)).toHaveCount(1);
      expect(await idbCount(page, 'media')).toBe(1);
      observed = 'editor opened, media stored in background, project reopens';
    } finally { await observe(info, 'MEDIA-IMPORT', 'import speed', observed, 'no blocking copy'); }
  });

  test('MEDIA-PLAY playhead follows the video (no racing ahead)', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      const t0 = Date.now();
      await page.getByRole('button', { name: 'Play' }).click();
      await page.waitForTimeout(2000);
      await page.getByRole('button', { name: 'Pause' }).click();
      const wall = (Date.now() - t0) / 1000;
      const shown = await page.locator('span.tabular-nums').first().innerText();
      const sec = +shown.split('/')[0].trim().split(':')[1];
      observed = `${sec}s shown after ${wall.toFixed(2)}s`;
      expect(sec).toBeGreaterThan(1.2);
      expect(sec).toBeLessThanOrEqual(wall + 0.15);
    } finally { await observe(info, 'MEDIA-PLAY', 'playback clock', observed, 'playhead ≈ real time, never ahead'); }
  });

  test('MEDIA-CROP crop 9:16 on the video, drag the box, export is 720x1280', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Crop').click();
      const overlay = page.locator('[data-crop-overlay]');
      await expect(overlay).toBeVisible();
      // every listed size works and changes the video size to that shape
      for (const [name, size] of [['1:1', '720x720'], ['4:5', '720x900'], ['16:9', '1280x720'], ['21:9', '1680x720'], ['3:4', '720x960'], ['Original', '1280x720']]) {
        await page.getByRole('button', { name: new RegExp('^' + name.replace('.', '\\.')) }).click();
        await expect.poll(async () => { const p = (await idbProjects(page))[0]; return `${p.width}x${p.height}`; }, { message: name }).toBe(size);
      }
      await page.getByLabel('Ratio width').fill('2'); await page.getByLabel('Ratio height').fill('3');
      await btn(page, 'Apply').click();
      await expect.poll(async () => { const p = (await idbProjects(page))[0]; return `${p.width}x${p.height}`; }).toBe('720x1080');
      await page.getByRole('button', { name: /^9:16/ }).click();
      await expect.poll(async () => { const p = (await idbProjects(page))[0]; return `${p.width}x${p.height}`; }).toBe('720x1280');
      const before = (await idbProjects(page))[0].clips[0].crop;
      expect(Math.abs(before.x - (1 - before.w) / 2)).toBeLessThan(0.01); // centred
      const b = await page.locator('[data-crop-box]').boundingBox();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2 - 400, b.y + b.height / 2, { steps: 8 });
      await page.mouse.up();
      await expect.poll(async () => (await idbProjects(page))[0].clips[0].crop.x).toBeLessThan(0.01);
      const after = (await idbProjects(page))[0].clips[0].crop;
      expect(Math.abs(after.w / after.h * 1280 / 720 - 9 / 16)).toBeLessThan(0.01);
      await page.getByText('Done').click();
      await expect(overlay).toHaveCount(0);
      await btn(page, 'Export').first().click();
      const d = page.getByRole('dialog', { name: 'Export video' });
      await expect(d.getByText('Checking what this device can encode')).toHaveCount(0, { timeout: 30000 });
      await d.getByRole('button', { name: 'Export', exact: true }).click();
      await expect(d.getByText('Export complete')).toBeVisible({ timeout: 180000 });
      const dl = page.waitForEvent('download');
      await d.getByRole('button', { name: 'Save to device' }).click();
      const file = path.join(OUT, 'crop_9x16.mp4'); await (await dl).saveAs(file);
      const pr = ffprobe(file);
      observed = JSON.stringify({ crop: after, out: `${pr.w}x${pr.h}`, audio: pr.audio });
      expect(pr.w).toBe(720); expect(pr.h).toBe(1280);
    } finally { await observe(info, 'MEDIA-CROP', 'crop 9:16', observed, '720x1280 output'); }
  });

  test('MEDIA-CROP-FREE free crop: dragging a corner makes the video size follow the box', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Crop').click();
      await expect(page.locator('[data-crop-overlay]')).toBeVisible();
      const h = await page.getByLabel('Resize crop se').boundingBox();
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
      await page.mouse.down();
      await page.mouse.move(h.x + h.width / 2 - 250, h.y + h.height / 2 - 20, { steps: 8 });
      await page.mouse.up();
      await expect.poll(async () => { const p = (await idbProjects(page))[0]; const c = p.clips[0].crop; return c ? Math.abs(p.width / p.height - (c.w * 1280) / (c.h * 720)) : 9; }).toBeLessThan(0.01);
      const p = (await idbProjects(page))[0];
      observed = `crop ${JSON.stringify(p.clips[0].crop)} → video ${p.width}x${p.height}`;
      await page.getByText('Done').click();
      // the preview canvas now has the crop's shape (no black bars)
      const ar = await page.locator('canvas').first().evaluate((c) => c.width / c.height);
      expect(Math.abs(ar - p.width / p.height)).toBeLessThan(0.02);
    } finally { await observe(info, 'MEDIA-CROP-FREE', 'free crop', observed, 'video size = crop shape'); }
  });

  test('MEDIA-CROP-SAVE chosen crop size is saved: reopen, reload, new clips and apply to all', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Crop').click();
      await page.getByRole('button', { name: /^9:16/ }).click();
      await page.getByText('Done').click();
      // reopen: 9:16 still selected
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Crop').click();
      await expect(page.getByRole('button', { name: /^9:16/ })).toHaveAttribute('aria-pressed', 'true');
      await page.getByText('Done').click();
      // after reload too
      await expect.poll(async () => (await idbProjects(page))[0].cropRatio?.id).toBe('9:16');
      await page.reload();
      await expect(btn(page, 'Export')).toBeVisible();
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Crop').click();
      await expect(page.getByRole('button', { name: /^9:16/ })).toHaveAttribute('aria-pressed', 'true');
      await page.getByText('Done').click();
      // a new clip added to the project gets the same crop automatically
      await pick(page, () => page.getByRole('button', { name: 'Add media' }).click(), ['sync10s.mp4']);
      await expect(mainClips(page)).toHaveCount(2);
      await expect.poll(async () => (await idbProjects(page))[0].clips.map((c) => c.cropRatio?.id).join(',')).toBe('9:16,9:16');
      // apply to all: switch clip 1 to 1:1 and apply to every clip
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Crop').click();
      await page.getByRole('button', { name: /^1:1/ }).click();
      await btn(page, 'Apply to all clips').click();
      await expect.poll(async () => (await idbProjects(page))[0].clips.map((c) => c.cropRatio?.id).join(',')).toBe('1:1,1:1');
      const p = (await idbProjects(page))[0];
      observed = `clips ${p.clips.map((c) => c.cropRatio.id).join(',')}, video ${p.width}x${p.height}`;
      expect(`${p.width}x${p.height}`).toBe('720x720');
    } finally { await observe(info, 'MEDIA-CROP-SAVE', 'crop setting saved', observed, 'kept on reopen/reload, used for new clips'); }
  });

  test('MEDIA-ANIM clip In animation, shape mask and Replace clip: preview data and exported pixels', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await mainClips(page).nth(0).locator('> *').first().click();
      // In animation: Fade, 0.5 s
      await btn(page, 'Animation').click();
      await btn(page, 'Fade').click();
      await expect.poll(async () => JSON.stringify((await idbProjects(page))[0].clips[0].anim)).toBe('{"in":{"id":"fade","dur":0.5}}');
      // Out tab is separate
      await btn(page, 'Out').click();
      await expect(btn(page, 'None')).toHaveAttribute('aria-pressed', 'true');
      await page.getByText('Done').click();
      // Mask: small circle in the middle
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Mask').click();
      await btn(page, 'Circle').click();
      await page.getByRole('slider', { name: 'Size', exact: true }).fill('30');
      await expect.poll(async () => (await idbProjects(page))[0].clips[0].mask?.size).toBe(0.3);
      await page.getByText('Done').click();
      const file = await exportVideo(page, 'anim_mask.mp4');
      // 16x9 grey thumbnails of the first 40 frames
      const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '40', '-vf', 'scale=16:9,format=gray', '-f', 'rawvideo', '-']);
      const frames = []; for (let i = 0; i + 144 <= raw.length; i += 144) frames.push(raw.subarray(i, i + 144));
      const centre = (f) => f[4 * 16 + 8], corner = (f) => f[0];
      let flash = 0; frames.forEach((f, i) => { if (centre(f) > centre(frames[flash])) flash = i; });
      const res = { frame0Centre: centre(frames[0]), flashFrame: flash, flashCentre: centre(frames[flash]), flashCorner: corner(frames[flash]) };
      // Replace the clip with a photo: same place and length, other media
      await mainClips(page).nth(0).locator('> *').first().click();
      await pick(page, () => btn(page, 'Replace').click(), ['portrait.jpg']);
      await expect.poll(async () => { const q = (await idbProjects(page))[0]; const m = q.media.find((x) => x.id === q.clips[0].mediaId); return `${q.clips.length}:${m?.kind}:${q.clips[0].out - q.clips[0].in}`; }).toBe('1:image:10');
      observed = JSON.stringify(res) + ' replaced→image 10 s';
      expect(res.frame0Centre).toBeLessThan(60); // fade-in starts dark (white flash at 0 s is hidden)
      expect(res.flashCentre).toBeGreaterThan(180); // flash at 1 s visible inside the circle
      expect(res.flashCorner).toBeLessThan(40); // and cut away outside it
    } finally { await observe(info, 'MEDIA-ANIM', 'animation + mask + replace', observed, 'dark first frame, bright centre, black corner, replaced clip'); }
  });

  test('MEDIA-SLOWSEEK preview is not left black when the phone decodes slowly', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      // imitate a slow decoder: for 1.5 s after each seek the video reports "seeking" and has no picture
      await page.evaluate(() => {
        const V = HTMLMediaElement.prototype, last = new WeakMap();
        const ct = Object.getOwnPropertyDescriptor(V, 'currentTime'), sk = Object.getOwnPropertyDescriptor(V, 'seeking');
        const slow = (v) => performance.now() - (last.get(v) ?? -1e9) < 1500;
        Object.defineProperty(V, 'currentTime', { ...ct, set(x) { last.set(this, performance.now()); ct.set.call(this, x); } });
        Object.defineProperty(V, 'seeking', { ...sk, get() { return slow(this) || sk.get.call(this); } });
        const C = CanvasRenderingContext2D.prototype, di = C.drawImage;
        C.drawImage = function (el, ...a) { if (el instanceof HTMLVideoElement && slow(el)) return; return di.call(this, el, ...a); };
      });
      for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next frame' }).click();
      await page.waitForTimeout(3500);
      const sum = await page.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data; return d[0] + d[1] + d[2]; });
      observed = `centre pixel sum ${sum}`;
      expect(sum).toBeGreaterThan(60); // the test video is #202040 between flashes
    } finally { await observe(info, 'MEDIA-SLOWSEEK', 'slow decoder', observed, 'picture shown when the frame arrives'); }
  });

  test('MEDIA-LOOKS filters, effects, transitions and animations show a picture; picking a transition plays it', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await newProject(page);
      await pick(page, () => page.getByRole('button', { name: 'Add media' }).first().click(), ['sync10s.mp4']);
      await expect(mainClips(page)).toHaveCount(2);
      const ready = () => page.locator('[data-look="ready"]').count();
      const counts = {};
      await mainClips(page).nth(0).locator('> *').first().click();
      for (const tool of ['Filters', 'Effects', 'Animation']) {
        await btn(page, tool).click();
        await expect.poll(ready, { message: tool, timeout: 20000 }).toBeGreaterThanOrEqual(4);
        await expect(page.locator('[data-look="loading"]:visible')).toHaveCount(0, { timeout: 20000 }).catch(() => {});
        counts[tool] = await ready();
        await page.getByText('Done').click();
      }
      // picking an animation plays it and stops on a visible frame
      await mainClips(page).nth(0).locator('> *').first().click();
      await btn(page, 'Animation').click();
      await btn(page, 'Zoom In').click();
      await expect(btn(page, 'Pause')).toBeVisible();
      await expect(btn(page, 'Play')).toBeVisible({ timeout: 15000 });
      await page.getByText('Done').click();
      await page.locator('button:has-text("⇄")').first().click();
      await expect.poll(ready, { message: 'transition', timeout: 20000 }).toBeGreaterThanOrEqual(4);
      counts.Transition = await ready();
      await btn(page, 'Dissolve').click();
      await expect.poll(async () => (await idbProjects(page))[0].clips.map((c) => c.transitionIn?.type ?? '-').join(',')).toContain('dissolve');
      await expect(btn(page, 'Play')).toBeVisible({ timeout: 20000 });
      const shown = await page.getByText(/^0:\d\d\.\d \/ /).first().innerText();
      counts.stoppedAt = shown;
      expect(parseFloat(shown.slice(2))).toBeGreaterThan(5); // stopped at the cut (about 10 s), not at 0
      observed = JSON.stringify(counts);
    } finally { await observe(info, 'MEDIA-LOOKS', 'picture previews', observed, 'thumbnails drawn, short auto-play'); }
  });

  test('MEDIA-FRAMES every exported frame is the right one (no repeated or skipped frames)', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      // each frame carries its own number as 8 black/white blocks
      const src = path.join(MEDIA, `code-${info.workerIndex}.mp4`), out = path.join(OUT, `frames-${info.workerIndex}.mp4`);
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "color=black:s=640x360:r=30:d=3,format=gray,geq=lum='255*mod(floor(N/pow(2\\,floor(X/80)))\\,2)'", '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-crf', '12', src]);
      const numbers = (f) => {
        const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'scale=640:360,crop=640:8:0:176,format=gray', '-fps_mode', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1e8 });
        const o = [];
        for (let i = 0; i + 5120 <= raw.length; i += 5120) { let n = 0; for (let b = 0; b < 8; b++) if (raw[i + 4 * 640 + b * 80 + 40] > 128) n += 1 << b; o.push(n); }
        return o;
      };
      await openApp(page);
      await pick(page, () => page.getByText('New Video Project').click(), [path.basename(src)]);
      await page.waitForURL(/video\//);
      await btn(page, 'Export').first().click();
      const d = page.getByRole('dialog');
      await expect(d.getByText('Checking what')).toBeHidden();
      await btn(d, 'Export').click();
      await expect(d.getByText('Export complete')).toBeVisible({ timeout: 45000 });
      const dl = page.waitForEvent('download');
      await btn(d, 'Save to device').click();
      await (await dl).saveAs(out);
      const got = numbers(out), want = numbers(src);
      observed = `${got.length} frames, ${got.filter((n, i) => n !== want[i]).length} wrong`;
      expect(got).toEqual(want);
    } finally { await observe(info, 'MEDIA-FRAMES', 'numbered frames', observed, '90 frames, 0 wrong'); }
  });

  test('MEDIA-VOICE recording a voice-over adds it with its real length', async ({ playwright }, info) => {
    let observed = 'Incomplete';
    const b = await playwright.chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
    try {
      const page = await b.newPage();
      await openApp(page);
      await pick(page, () => page.getByText('New Video Project').click(), ['sync10s.mp4']);
      await page.waitForURL(/video\//);
      await page.locator('nav').getByRole('button', { name: 'Audio', exact: true }).click();
      await btn(page, 'Record voice-over').click();
      await page.waitForTimeout(2000);
      await btn(page, 'Stop recording').click();
      await expect.poll(async () => (await idbProjects(page))[0].audio.length).toBe(1);
      const a = (await idbProjects(page))[0].audio[0];
      observed = `length ${(a.out - a.in).toFixed(2)} s`;
      expect(a.out - a.in).toBeGreaterThan(1.2); expect(a.out - a.in).toBeLessThan(4);
    } finally { await b.close(); await observe(info, 'MEDIA-VOICE', 'voice-over', observed, 'about 2 s'); }
  });

  test('MEDIA-TOUCH a swipe scrolls the timeline, a tap shows the clip, new text is visible at once, the end is not black', async ({ browser }, info) => {
    let observed = 'Incomplete';
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true });
    try {
      const page = await ctx.newPage();
      await openApp(page);
      await pick(page, () => page.getByText('New Video Project').click(), ['sync10s.mp4', 'portrait.jpg']);
      await expect(mainClips(page)).toHaveCount(2);
      await expect.poll(async () => (await idbProjects(page))[0].clips.length).toBe(2);
      const order = (await idbProjects(page))[0].clips.map((c) => c.id).join();
      const cdp = await ctx.newCDPSession(page);
      const box = await mainClips(page).nth(0).locator('> *').first().boundingBox();
      const y = box.y + box.height / 2;
      const touch = (type, x) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      const left = () => mainClips(page).nth(0).evaluate((e) => e.closest('.overflow-x-auto').scrollLeft);
      for (let i = 0; i < 2; i++) { await touch('touchStart', 330); for (let x = 310; x >= 30; x -= 20) await touch('touchMove', x); await touch('touchEnd'); }
      const scrolled = await left();
      expect(scrolled).toBeGreaterThan(400);
      // tap clip 2: the playhead goes to it
      const b2 = await mainClips(page).nth(1).locator('> *').first().boundingBox();
      await page.touchscreen.tap(b2.x + 60, y);
      await expect(page.getByText('0:10.0 / 0:13.0')).toBeVisible();
      expect((await idbProjects(page))[0].clips.map((c) => c.id).join()).toBe(order);
      // brightness spread of the preview: text on a plain background gives white pixels
      const white = () => page.locator('canvas').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, c.height * 0.4 | 0, c.width, c.height * 0.2 | 0).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 250 && d[i + 1] > 250 && d[i + 2] > 250) n++; return n; });
      const before = await white();
      await page.locator('nav').getByRole('button', { name: 'Back', exact: true }).click();
      await page.locator('nav').getByRole('button', { name: 'Text', exact: true }).click();
      await expect.poll(white).toBeGreaterThan(before + 300);
      // play to the end: the last picture stays
      await page.locator('nav').getByRole('button', { name: 'Back', exact: true }).click();
      await btn(page, 'Play').click();
      await expect(page.getByText('0:13.0 / 0:13.0')).toBeVisible({ timeout: 20000 });
      await expect(btn(page, 'Play')).toBeVisible();
      const lit = () => page.locator('canvas').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += Math.max(d[i], d[i + 1], d[i + 2]); return n / (d.length / 4); });
      await page.waitForTimeout(700);
      const end = await lit();
      observed = `scrolled ${Math.round(scrolled)} px, order kept, end brightness ${Math.round(end)}`;
      expect(end).toBeGreaterThan(40);
    } finally { await ctx.close(); await observe(info, 'MEDIA-TOUCH', 'phone gestures', observed, 'scroll, tap-to-show, visible text, last frame kept'); }
  });

  test('MEDIA-PHOTO portrait JPG keeps aspect ratio; transparent PNG keeps transparency', async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      // Photo Resizer, long side 1080 → 608x1080 (1080x1920 source)
      await openApp(page, { hash: '#/tool/photo-resize' });
      await pick(page, () => page.getByRole('button', { name: /Choose photos/ }).click(), ['portrait.jpg']);
      await btn(page, 'JPG').click();
      await btn(page, '1080px').click();
      await page.getByRole('button', { name: /Process 1 photo/ }).dblclick(); // double-click must not duplicate
      const row = page.getByText('portrait.jpg', { exact: true }).locator('..');
      await expect(row).toBeVisible({ timeout: 30000 });
      await expect(page.getByText('portrait.jpg', { exact: true })).toHaveCount(1);
      let dl = page.waitForEvent('download');
      await row.getByRole('button').click();
      const jpg = path.join(OUT, 'portrait_1080.jpg'); await (await dl).saveAs(jpg);
      const pj = ffprobe(jpg);
      expect(Math.max(pj.w, pj.h)).toBe(1080);
      expect(Math.abs(pj.w / pj.h - 1080 / 1920)).toBeLessThan(0.003);
      expect(await idbCount(page, 'exports')).toBe(1);
      // Image to PNG keeps alpha
      await page.goto(base + '/#/tool/image-to-png');
      await expect(h1(page, 'Image to PNG')).toBeVisible();
      await pick(page, () => page.getByRole('button', { name: /Choose photos/ }).click(), ['alpha.png']);
      await page.getByRole('button', { name: /Process 1 photo/ }).click();
      const row2 = page.getByText('alpha.png', { exact: true }).locator('..');
      await expect(row2).toBeVisible({ timeout: 30000 });
      dl = page.waitForEvent('download');
      await row2.getByRole('button').click();
      const png = path.join(OUT, 'alpha_out.png'); await (await dl).saveAs(png);
      const pp = ffprobe(png);
      const px = (x, y) => [...execFileSync('ffmpeg', ['-v', 'error', '-i', png, '-vf', `format=rgba,crop=1:1:${x}:${y}`, '-f', 'rawvideo', '-'])];
      const corner = px(10, 10), centre = px(400, 300);
      observed = JSON.stringify({ jpg: `${pj.w}x${pj.h}`, png: `${pp.w}x${pp.h} ${pp.pix}`, cornerA: corner[3], centre });
      expect(pp.w).toBe(800); expect(pp.h).toBe(600);
      expect(corner[3]).toBe(0);
      expect(centre[3]).toBe(255);
      expect(centre[0]).toBeGreaterThan(240);
    } finally { await observe(info, 'MEDIA-PHOTO', 'portrait JPG + transparent PNG', observed, 'aspect kept, alpha kept'); }
  });
});

for (const kind of ['video', 'photo']) {
  test(`TPL-PREVIEW ${kind} templates can be seen before choosing any media`, async ({ page }, info) => {
    let observed = 'Incomplete';
    try {
      await openApp(page); // Home first: it creates the device database that is checked below
      await expect(page.getByText('New Video Project')).toBeVisible();
      await page.evaluate((k) => { location.hash = `#/templates/${k}`; }, kind);
      await expect.poll(() => page.locator('[data-template-thumb="ready"]').count(), { timeout: 60000 }).toBe(20);
      await page.locator(`[data-template="${kind === 'video' ? 'v-bday' : 'p-bday'}"]`).click();
      if (kind === 'video') {
        const c = page.locator('[data-template-live="playing"]');
        await expect(c).toBeVisible({ timeout: 20000 });
        const shot = () => c.evaluate((el) => el.toDataURL());
        const first = await shot();
        await expect.poll(async () => (await shot()) !== first, { timeout: 10000 }).toBe(true);
        await page.getByRole('button', { name: 'Pause preview' }).click();
        await page.waitForTimeout(200);
        const paused = await shot(); await page.waitForTimeout(500);
        expect(await shot()).toBe(paused);
      } else await expect(page.locator('[data-template-photo-preview]')).toBeVisible({ timeout: 20000 });
      await page.setViewportSize({ width: 375, height: 667 });
      await expect(page.getByRole('button', { name: kind === 'video' ? 'Use with my media' : 'Use with my photo' })).toBeInViewport({ ratio: 1 });
      // previews never create projects or store the sample pictures
      expect(await idbCount(page, 'projects')).toBe(0);
      expect(await idbCount(page, 'media')).toBe(0);
      observed = '20 card pictures + live preview, nothing stored';
    } finally { await observe(info, 'TPL-PREVIEW-' + kind, 'preview before upload', observed, 'visible without media'); }
  });
}
