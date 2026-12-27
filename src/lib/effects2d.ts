// Procedural 2D overlay effects (rain, snow, fire, ...). Deterministic in time so preview == export.

function rnd(i: number, s = 1) { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); }

export function drawOverlayEffect(ctx: CanvasRenderingContext2D, id: string, k: number, t: number, W: number, H: number) {
  if (k <= 0) return;
  const u = Math.min(W, H) / 1080;
  ctx.save();
  switch (id) {
    case 'letterbox': {
      const bar = H * 0.11 * k * (W > H ? 1 : 0.6);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, bar);
      ctx.fillRect(0, H - bar, W, bar);
      break;
    }
    case 'vhs': {
      ctx.globalAlpha = 0.85 * k;
      ctx.fillStyle = '#fff';
      ctx.font = `bold ${Math.round(48 * u)}px monospace`;
      ctx.shadowColor = '#000'; ctx.shadowBlur = 6 * u;
      ctx.fillText('PLAY ▶', 50 * u, 90 * u);
      const secs = Math.floor(t);
      ctx.fillText(`00:${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`, 50 * u, H - 60 * u);
      const y = ((t * 0.35) % 1) * H;
      ctx.globalAlpha = 0.18 * k;
      ctx.fillRect(0, y, W, 18 * u);
      break;
    }
    case 'sparkle': {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 40; i++) {
        const ph = (t * (0.6 + rnd(i, 3)) + rnd(i, 4)) % 1;
        const a = Math.sin(ph * Math.PI) * k;
        const x = rnd(i, 1) * W, y = rnd(i, 2) * H, r = (6 + rnd(i, 5) * 16) * u * a;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        for (let j = 0; j < 8; j++) {
          const ang = (j * Math.PI) / 4, rr = j % 2 ? r * 0.25 : r;
          ctx.lineTo(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr);
        }
        ctx.fill();
      }
      break;
    }
    case 'rain': {
      ctx.strokeStyle = 'rgba(200,220,255,0.55)';
      ctx.lineWidth = 2 * u;
      ctx.globalAlpha = k;
      const n = Math.round(160 * k);
      for (let i = 0; i < n; i++) {
        const sp = 1.4 + rnd(i, 2);
        const y = ((rnd(i, 1) + t * sp) % 1) * (H + 100 * u) - 50 * u;
        const x = rnd(i, 3) * W - y * 0.15;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 8 * u, y + 40 * u); ctx.stroke();
      }
      break;
    }
    case 'snow': {
      ctx.fillStyle = '#fff';
      const n = Math.round(140 * k);
      for (let i = 0; i < n; i++) {
        const sp = 0.08 + rnd(i, 2) * 0.12;
        const y = ((rnd(i, 1) + t * sp) % 1) * H;
        const x = (rnd(i, 3) * W + Math.sin(t * 1.5 + i) * 20 * u + W) % W;
        ctx.globalAlpha = (0.5 + rnd(i, 4) * 0.5) * k;
        ctx.beginPath(); ctx.arc(x, y, (2 + rnd(i, 5) * 5) * u, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'fire': {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 90; i++) {
        const life = (t * (0.5 + rnd(i, 2) * 0.6) + rnd(i, 1)) % 1;
        const x = rnd(i, 3) * W + Math.sin(life * 6 + i) * 30 * u;
        const y = H - life * H * 0.45;
        const r = (60 * (1 - life) + 10) * u;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(255,${Math.round(200 - life * 150)},60,${0.5 * k * (1 - life)})`);
        g.addColorStop(1, 'rgba(255,60,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      break;
    }
    case 'smoke': {
      for (let i = 0; i < 26; i++) {
        const life = (t * 0.07 + rnd(i, 1)) % 1;
        const x = rnd(i, 2) * W + life * 120 * u;
        const y = H - life * H * 1.1;
        const r = (120 + life * 260) * u;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, `rgba(200,200,210,${0.22 * k * Math.sin(life * Math.PI)})`);
        g.addColorStop(1, 'rgba(200,200,210,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - r, y - r, r * 2, r * 2);
      }
      break;
    }
    case 'lightning': {
      const slot = Math.floor(t * 2.5);
      if (rnd(slot, 9) < 0.35 * k) {
        const ph = (t * 2.5) % 1;
        const a = Math.max(0, 1 - ph * 2.5);
        ctx.fillStyle = `rgba(220,230,255,${0.45 * a})`;
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = `rgba(255,255,255,${a})`;
        ctx.shadowColor = '#9bd'; ctx.shadowBlur = 25 * u; ctx.lineWidth = 5 * u;
        ctx.beginPath();
        let x = rnd(slot, 1) * W, y = 0;
        ctx.moveTo(x, y);
        for (let j = 1; j < 12; j++) { x += (rnd(slot * 13 + j, 2) - 0.5) * 120 * u; y += H / 18; ctx.lineTo(x, y); }
        ctx.stroke();
      }
      break;
    }
    case 'bokeh': {
      ctx.globalCompositeOperation = 'screen';
      const cols = ['255,200,120', '120,240,230', '180,140,255', '255,255,255'];
      for (let i = 0; i < 30; i++) {
        const x = (rnd(i, 1) * W + Math.sin(t * 0.3 + i) * 40 * u);
        const y = (rnd(i, 2) * H + Math.cos(t * 0.25 + i) * 40 * u);
        const r = (30 + rnd(i, 3) * 70) * u;
        ctx.fillStyle = `rgba(${cols[i % 4]},${0.18 * k})`;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'lightleak': {
      ctx.globalCompositeOperation = 'screen';
      const x = W * (0.5 + 0.5 * Math.sin(t * 0.6)), y = H * (0.3 + 0.3 * Math.cos(t * 0.4));
      const g = ctx.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.7);
      g.addColorStop(0, `rgba(255,150,60,${0.55 * k})`);
      g.addColorStop(0.5, `rgba(255,60,120,${0.25 * k})`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      break;
    }
    case 'scratches': {
      ctx.strokeStyle = `rgba(255,255,255,${0.35 * k})`;
      ctx.lineWidth = 1.5 * u;
      const f = Math.floor(t * 24);
      for (let i = 0; i < 4; i++) {
        if (rnd(f + i, 7) > 0.5) continue;
        const x = rnd(f * 3 + i, 1) * W;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + (rnd(i, f) - 0.5) * 20 * u, H); ctx.stroke();
      }
      for (let i = 0; i < 12; i++) {
        ctx.fillStyle = `rgba(0,0,0,${0.5 * k})`;
        if (rnd(f + i, 3) < 0.4) ctx.fillRect(rnd(f + i, 4) * W, rnd(f + i, 5) * H, 3 * u, 3 * u);
      }
      break;
    }
    case 'lensflare': {
      ctx.globalCompositeOperation = 'screen';
      const sx = W * (0.2 + 0.1 * Math.sin(t * 0.5)), sy = H * 0.2;
      const cx = W / 2, cy = H / 2;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, 260 * u);
      g.addColorStop(0, `rgba(255,255,240,${0.9 * k})`); g.addColorStop(1, 'rgba(255,200,120,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const ghosts = [0.4, 0.7, 1.1, 1.5, 1.9];
      ghosts.forEach((gpos, i) => {
        const x = sx + (cx - sx) * gpos * 1.2, y = sy + (cy - sy) * gpos * 1.2;
        ctx.fillStyle = `rgba(${i % 2 ? '120,220,255' : '255,160,220'},${0.16 * k})`;
        ctx.beginPath(); ctx.arc(x, y, (30 + i * 22) * u, 0, Math.PI * 2); ctx.fill();
      });
      break;
    }
  }
  ctx.restore();
}

/** Deterministic camera-shake offset in pixels. */
export function shakeOffset(t: number, k: number, unit: number) {
  const f = t * 18;
  const n = (s: number) => Math.sin(f * 1.7 + s) * 0.6 + Math.sin(f * 3.1 + s * 2) * 0.4;
  return { x: n(1) * 22 * unit * k, y: n(5) * 22 * unit * k, r: n(9) * 1.2 * k };
}
