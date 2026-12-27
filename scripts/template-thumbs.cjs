// Makes public/templates/<id>.jpg for every template, using the app's own renderer in Chromium.
// Run after changing a template or a sample picture:  npm run build && npm run thumbs && npm run build
const { chromium } = require('@playwright/test');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..'), out = path.join(root, 'public', 'templates');
const PORT = 4173; // if a preview server is already running it is used as it is
(async () => {
  const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    fs.mkdirSync(out, { recursive: true });
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    await ctx.route('**/templates/*.jpg', (r) => r.abort()); // forces the app to draw each picture
    for (let i = 0; i < 40; i++) { try { await fetch(`http://localhost:${PORT}/`); break; } catch { await new Promise((r) => setTimeout(r, 250)); } }
    let n = 0;
    for (const kind of ['video', 'photo']) {
      const page = await ctx.newPage();
      await page.goto(`http://localhost:${PORT}/#/templates/${kind}`);
      await page.waitForSelector('[data-template]');
      await page.waitForFunction(() => document.querySelectorAll('[data-template-thumb="ready"]').length === document.querySelectorAll('[data-template]').length, null, { timeout: 120000 });
      const pics = await page.$$eval('[data-template]', (els) => els.map((e) => [e.dataset.template, e.querySelector('img').src]));
      for (const [id, src] of pics) {
        if (!src.startsWith('data:image/jpeg')) throw new Error('not drawn: ' + id);
        fs.writeFileSync(path.join(out, id + '.jpg'), Buffer.from(src.split(',')[1], 'base64')); n++;
      }
      await page.close();
    }
    console.log(`${n} template pictures written`);
  } finally { await browser.close(); server.kill(); }
})().catch((e) => { console.error(e); process.exit(1); });
