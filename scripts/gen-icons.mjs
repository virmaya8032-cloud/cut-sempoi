/* global Image, document */
// Renders scripts/logo-source.jpg (the owner's logo) to all PWA icon sizes using the preinstalled Chromium.
// Normal icons: rounded corners made transparent. Maskable icons: logo scaled into the safe zone on the brand background.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require(require.resolve('playwright', { paths: [execSync('npm root -g').toString().trim()] }));
const src = 'data:image/jpeg;base64,' + readFileSync(new URL('./logo-source.jpg', import.meta.url)).toString('base64');
const out = new URL('../public/icons/', import.meta.url).pathname;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<html><body></body></html>');
async function render(size, maskable, fullBleed = false) {
  const b64 = await page.evaluate(async ({ src, size, maskable, fullBleed }) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = document.createElement('canvas'); c.width = c.height = size;
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high';
    if (fullBleed) {
      // iPhone/iPad: square, edge to edge; iOS applies its own rounded mask
      const m = img.naturalWidth * 0.035, w = img.naturalWidth - 2 * m;
      x.fillStyle = '#12061e'; x.fillRect(0, 0, size, size);
      x.drawImage(img, m, m, w, w, 0, 0, size, size);
    } else if (maskable) {
      // Android adaptive icons crop to a circle/squircle: keep the whole logo (incl. the name) inside the safe zone
      x.fillStyle = '#12061e'; x.fillRect(0, 0, size, size);
      const s = size * 0.72, o = (size - s) / 2;
      x.save(); x.beginPath(); x.roundRect(o, o, s, s, s * 0.2); x.clip(); x.drawImage(img, o, o, s, s); x.restore();
    } else {
      // trim the black margin around the rounded square (about 1.5%) and round the corners
      const m = img.naturalWidth * 0.015, w = img.naturalWidth - 2 * m;
      x.beginPath(); x.roundRect(0, 0, size, size, size * 0.2); x.clip();
      x.drawImage(img, m, m, w, w, 0, 0, size, size);
    }
    return c.toDataURL('image/png').split(',')[1];
  }, { src, size, maskable, fullBleed });
  return Buffer.from(b64, 'base64');
}
const { writeFileSync } = await import('node:fs');
for (const s of [48, 72, 96, 128, 144, 152, 192, 384, 512]) writeFileSync(out + `icon-${s}.png`, await render(s, false));
writeFileSync(out + 'logo.png', await render(512, false));
writeFileSync(out + 'maskable-192.png', await render(192, true));
writeFileSync(out + 'maskable-512.png', await render(512, true));
// apple-touch icons are shown square (iOS rounds them itself): full-bleed version.
// Also written at the site root, where iOS looks when the page's link tag is not read.
const ati = await render(180, false, true);
writeFileSync(out + 'apple-touch-icon.png', ati);
const pub = new URL('../public/', import.meta.url).pathname;
writeFileSync(pub + 'apple-touch-icon.png', ati);
writeFileSync(pub + 'apple-touch-icon-precomposed.png', ati);
writeFileSync(out + 'apple-touch-icon-167.png', await render(167, false, true));
writeFileSync(out + 'apple-touch-icon-152.png', await render(152, false, true));
await browser.close();
console.log('icons written');
