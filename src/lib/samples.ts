// Built-in sample pictures, drawn in code (original artwork, no downloads). They let people see a template
// working before they choose their own photos. They live in memory only and are never saved to a project.
import type { MediaMeta } from './types';
import { registerMemoryMedia } from './media';

const SIZE = 1080;
type Painter = (g: CanvasRenderingContext2D, rnd: () => number) => void;

function seeded(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
function grad(g: CanvasRenderingContext2D, stops: string[], y0 = 0, y1 = SIZE) {
  const l = g.createLinearGradient(0, y0, 0, y1);
  stops.forEach((c, i) => l.addColorStop(i / (stops.length - 1), c));
  return l;
}
function hills(g: CanvasRenderingContext2D, base: number, amp: number, color: string, rnd: () => number, peaks = 5) {
  g.fillStyle = color; g.beginPath(); g.moveTo(0, SIZE);
  const pts = Array.from({ length: peaks + 1 }, (_, i) => [i * SIZE / peaks, base - rnd() * amp]);
  g.lineTo(0, pts[0][1]);
  for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; g.quadraticCurveTo((x0 + x1) / 2, Math.min(y0, y1) - amp * 0.4 * rnd(), x1, y1); }
  g.lineTo(SIZE, SIZE); g.closePath(); g.fill();
}

const PAINTERS: { name: string; paint: Painter }[] = [
  { name: 'Sunset beach', paint: (g, rnd) => {
    g.fillStyle = grad(g, ['#2b1055', '#d53369', '#ff9a44', '#ffd56b'], 0, SIZE * 0.62); g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(SIZE * 0.5, SIZE * 0.58, 150, 0, Math.PI * 2); g.fill();
    g.fillStyle = grad(g, ['#ff7e5f', '#3a1c71'], SIZE * 0.6, SIZE); g.fillRect(0, SIZE * 0.6, SIZE, SIZE * 0.4);
    g.fillStyle = 'rgba(255,240,180,0.55)';
    for (let i = 0; i < 16; i++) { const y = SIZE * 0.62 + i * 22, w = 300 - i * 14 + rnd() * 60; g.fillRect(SIZE / 2 - w / 2, y, w, 6); }
    g.fillStyle = '#1a0b2e'; g.beginPath(); g.moveTo(0, SIZE); g.quadraticCurveTo(SIZE * 0.3, SIZE * 0.84, SIZE * 0.62, SIZE); g.fill();
    g.strokeStyle = '#1a0b2e'; g.lineWidth = 16; g.beginPath(); g.moveTo(170, SIZE); g.quadraticCurveTo(200, 720, 300, 600); g.stroke();
    g.fillStyle = '#1a0b2e';
    for (let i = 0; i < 6; i++) { g.save(); g.translate(300, 600); g.rotate(-Math.PI / 2 + (i - 2.5) * 0.55); g.beginPath(); g.ellipse(80, 0, 95, 18, 0.25, 0, Math.PI * 2); g.fill(); g.restore(); }
  } },
  { name: 'Mountains', paint: (g, rnd) => {
    g.fillStyle = grad(g, ['#4facfe', '#a1e4ff', '#e8f8ff']); g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (let i = 0; i < 4; i++) { const x = rnd() * SIZE, y = 80 + rnd() * 220; for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(x + k * 45, y + (k % 2) * -18, 46, 0, Math.PI * 2); g.fill(); } }
    hills(g, 560, 260, '#6c7fa8', rnd, 4);
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(430, 330); g.lineTo(520, 250); g.lineTo(610, 340); g.lineTo(560, 320); g.lineTo(520, 350); g.lineTo(480, 320); g.closePath(); g.fill();
    hills(g, 720, 160, '#3f5e5a', rnd, 6);
    hills(g, 860, 90, '#24433b', rnd, 8);
    g.fillStyle = '#14281f';
    for (let i = 0; i < 14; i++) { const x = rnd() * SIZE, y = 900 + rnd() * 120, h = 90 + rnd() * 70; g.beginPath(); g.moveTo(x, y - h); g.lineTo(x - h * 0.3, y); g.lineTo(x + h * 0.3, y); g.closePath(); g.fill(); }
  } },
  { name: 'City night', paint: (g, rnd) => {
    g.fillStyle = grad(g, ['#0b0b2b', '#2a1b5e', '#7a3b8f']); g.fillRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#fff';
    for (let i = 0; i < 90; i++) { g.globalAlpha = 0.3 + rnd() * 0.7; g.fillRect(rnd() * SIZE, rnd() * SIZE * 0.5, 3, 3); }
    g.globalAlpha = 1; g.fillStyle = '#ffeec2'; g.beginPath(); g.arc(800, 200, 80, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#2a1b5e'; g.beginPath(); g.arc(835, 180, 72, 0, Math.PI * 2); g.fill();
    let x = -20;
    while (x < SIZE) {
      const w = 90 + rnd() * 110, h = 260 + rnd() * 420, top = SIZE - h;
      g.fillStyle = `hsl(${250 + rnd() * 30},35%,${10 + rnd() * 8}%)`; g.fillRect(x, top, w, h);
      for (let wy = top + 24; wy < SIZE - 20; wy += 34) for (let wx = x + 14; wx < x + w - 20; wx += 26) if (rnd() > 0.45) { g.fillStyle = rnd() > 0.5 ? '#ffd76b' : '#ff7fc8'; g.fillRect(wx, wy, 12, 16); }
      x += w + 8;
    }
    g.fillStyle = 'rgba(255,45,149,0.25)'; g.fillRect(0, SIZE - 60, SIZE, 60);
  } },
  { name: 'Flower garden', paint: (g, rnd) => {
    g.fillStyle = grad(g, ['#ffecd2', '#fcb69f', '#c2f0c2'], 0, SIZE * 0.55); g.fillRect(0, 0, SIZE, SIZE);
    hills(g, 560, 80, '#7ccf6a', rnd, 3);
    g.fillStyle = grad(g, ['#4caf50', '#1b5e20'], SIZE * 0.55, SIZE); g.fillRect(0, SIZE * 0.62, SIZE, SIZE * 0.38);
    const colors = ['#ff2d95', '#ffe14d', '#9d3bff', '#ff7043', '#ffffff', '#ff4f81'];
    for (let i = 0; i < 70; i++) {
      const y = SIZE * 0.6 + rnd() * SIZE * 0.4, sc = 0.4 + (y - SIZE * 0.6) / (SIZE * 0.4), x = rnd() * SIZE, r = 26 * sc;
      g.strokeStyle = '#2e7d32'; g.lineWidth = 4 * sc; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 60 * sc); g.stroke();
      g.fillStyle = colors[Math.floor(rnd() * colors.length)];
      for (let k = 0; k < 6; k++) { const a = (k * Math.PI) / 3; g.beginPath(); g.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.75, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#ffcc33'; g.beginPath(); g.arc(x, y, r * 0.6, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(860, 160, 70, 0, Math.PI * 2); g.fill();
  } },
  { name: 'Celebration', paint: (g, rnd) => {
    g.fillStyle = grad(g, ['#3a0ca3', '#7209b7', '#f72585']); g.fillRect(0, 0, SIZE, SIZE);
    for (let i = 0; i < 7; i++) {
      const x = 120 + rnd() * 840, y = 260 + rnd() * 380, c = ['#ffe14d', '#4cc9f0', '#ff9e00', '#80ffdb', '#ff2d95'][i % 5];
      g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = 3; g.beginPath(); g.moveTo(x, y + 110); g.quadraticCurveTo(x + 30, y + 260, x - 10, SIZE); g.stroke();
      g.fillStyle = c; g.beginPath(); g.ellipse(x, y, 80, 100, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(x - 28, y - 35, 16, 28, -0.4, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 160; i++) { g.fillStyle = `hsl(${rnd() * 360},90%,65%)`; g.save(); g.translate(rnd() * SIZE, rnd() * SIZE); g.rotate(rnd() * 3); g.fillRect(-8, -4, 16, 8); g.restore(); }
  } },
  { name: 'Coffee table', paint: (g, rnd) => {
    g.fillStyle = grad(g, ['#d7b899', '#a47148']); g.fillRect(0, 0, SIZE, SIZE);
    g.strokeStyle = 'rgba(90,50,20,0.25)'; g.lineWidth = 3;
    for (let y = 30; y < SIZE; y += 46 + rnd() * 20) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(SIZE * 0.3, y + rnd() * 30 - 15, SIZE * 0.6, y + rnd() * 30 - 15, SIZE, y); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(560, 600, 300, 300, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(540, 560, 290, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#f2f2f2'; g.beginPath(); g.arc(540, 560, 210, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#5b3416'; g.beginPath(); g.arc(540, 560, 170, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#f5e1c8'; g.lineWidth = 14; g.beginPath(); g.moveTo(540, 470);
    g.bezierCurveTo(440, 520, 470, 620, 540, 650); g.bezierCurveTo(610, 620, 640, 520, 540, 470); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(860, 480, 70, 40, 0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#3e7d3a';
    for (let i = 0; i < 5; i++) { g.save(); g.translate(170, 260); g.rotate(i * 1.25); g.beginPath(); g.ellipse(70, 0, 80, 26, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
  } },
];

let cache: Promise<MediaMeta[]> | null = null;

/** The sample pictures as media items (generated once per session). */
export function samplePictures(): Promise<MediaMeta[]> {
  cache ??= (async () => {
    const out: MediaMeta[] = [];
    for (let i = 0; i < PAINTERS.length; i++) {
      const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
      const g = c.getContext('2d')!;
      PAINTERS[i].paint(g, seeded(7 + i * 31));
      const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw sample'))), 'image/jpeg', 0.86));
      const id = `sample-${i + 1}`;
      registerMemoryMedia(id, blob);
      const t = document.createElement('canvas'); t.width = 160; t.height = 160; t.getContext('2d')!.drawImage(c, 0, 0, 160, 160);
      out.push({ id, name: `${PAINTERS[i].name}.jpg`, kind: 'image', mime: 'image/jpeg', size: blob.size, duration: 0, width: SIZE, height: SIZE, thumb: t.toDataURL('image/jpeg', 0.7), hasAudio: false });
    }
    return out;
  })();
  return cache;
}
