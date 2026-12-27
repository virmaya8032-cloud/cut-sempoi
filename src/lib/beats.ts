// Simple local beat / onset detection on decoded audio (energy flux with adaptive threshold).
export function detectBeats(buf: AudioBuffer, minGap = 0.3): number[] {
  const d = buf.getChannelData(0);
  const rate = buf.sampleRate;
  const hop = Math.round(rate * 0.01); // 10 ms frames
  const energy: number[] = [];
  for (let i = 0; i + hop <= d.length; i += hop) { let e = 0; for (let j = 0; j < hop; j++) e += d[i + j] * d[i + j]; energy.push(Math.sqrt(e / hop)); }
  const flux = energy.map((e, i) => Math.max(0, e - (energy[i - 1] ?? 0)));
  const beats: number[] = [];
  const win = 50; // 0.5 s
  for (let i = 1; i < flux.length - 1; i++) {
    let mean = 0;
    const a = Math.max(0, i - win), b = Math.min(flux.length, i + win);
    for (let j = a; j < b; j++) mean += flux[j];
    mean /= b - a;
    const t = i * 0.01;
    if (flux[i] > mean * 1.8 && flux[i] > flux[i - 1] && flux[i] >= flux[i + 1] && flux[i] > 0.01 && (!beats.length || t - beats[beats.length - 1] >= minGap)) beats.push(t);
  }
  return beats;
}

/** Pick cut times from beats so each segment is at least `minLen` seconds. */
export function cutsFromBeats(beats: number[], count: number, minLen: number, fallback: number): number[] {
  const cuts: number[] = [];
  let last = 0;
  for (const b of beats) { if (b - last >= minLen) { cuts.push(b - last); last = b; } if (cuts.length >= count) break; }
  while (cuts.length < count) cuts.push(fallback);
  return cuts;
}
