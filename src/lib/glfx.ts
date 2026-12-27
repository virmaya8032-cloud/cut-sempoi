// WebGL colour + effects processor shared by the video and photo editors.
// Works on WebGL1 so it runs on iPhone/iPad Safari, Android and desktop.

export interface FxParams {
  bright: number; contrast: number; sat: number; expo: number; high: number; shad: number;
  temp: number; tint: number; vib: number; fade: number; vig: number; grain: number;
  sharp: number; clar: number; hue: number; blur: number;
  pix: number; rgb: number; mirror: number; fish: number; glitch: number; bw: number; sepia: number;
  poster: number; edge: number; scan: number; glow: number; teal: number; invert: number; dir: number; denoise: number;
  key: [number, number, number]; keyOn: number; keySim: number; keySmooth: number;
  lutAmt: number;
  crop: [number, number, number, number]; // x,y,w,h in source uv
}

export const neutralFx = (): FxParams => ({
  bright: 0, contrast: 0, sat: 0, expo: 0, high: 0, shad: 0, temp: 0, tint: 0, vib: 0, fade: 0, vig: 0, grain: 0,
  sharp: 0, clar: 0, hue: 0, blur: 0, pix: 0, rgb: 0, mirror: 0, fish: 0, glitch: 0, bw: 0, sepia: 0, poster: 0,
  edge: 0, scan: 0, glow: 0, teal: 0, invert: 0, dir: 0, denoise: 0, key: [0, 1, 0], keyOn: 0, keySim: 0.4, keySmooth: 0.1, lutAmt: 0,
  crop: [0, 0, 1, 1],
});

export function isNeutral(p: FxParams) {
  const n = neutralFx();
  for (const k of Object.keys(n) as (keyof FxParams)[]) {
    if (k === 'key' || k === 'keySim' || k === 'keySmooth') continue;
    if (k === 'crop') { if (p.crop.some((v, i) => Math.abs(v - n.crop[i]) > 1e-6)) return false; continue; }
    if (Math.abs((p[k] as number) - (n[k] as number)) > 1e-6) return false;
  }
  return true;
}

const VS = `attribute vec2 p; varying vec2 vUv; void main(){ vUv = p*0.5+0.5; gl_Position = vec4(p,0.,1.); }`;

const FS = `precision highp float;
varying vec2 vUv;
uniform sampler2D uTex; uniform sampler2D uLut;
uniform vec2 uPx; uniform vec4 uCrop; uniform float uTime;
uniform float uBright,uContrast,uSat,uExpo,uHigh,uShad,uTemp,uTint,uVib,uFade,uVig,uGrain,uSharp,uClar,uHue,uBlur;
uniform float uPix,uRgb,uMirror,uFish,uGlitch,uBw,uSepia,uPoster,uEdge,uScan,uGlow,uTeal,uInvert,uDir,uDenoise;
uniform vec3 uKey; uniform vec3 uKeyP; uniform vec2 uLutP;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
float luma(vec3 c){ return dot(c, vec3(0.299,0.587,0.114)); }
vec2 toSrc(vec2 uv){ return uCrop.xy + clamp(uv,0.,1.) * uCrop.zw; }
vec4 tap(vec2 uv){ return texture2D(uTex, toSrc(uv)); }
vec4 samp(vec2 uv){
  if (uRgb > 0.) {
    vec2 o = vec2(uRgb*0.02, 0.);
    vec4 c = tap(uv);
    return vec4(tap(uv+o).r, c.g, tap(uv-o).b, c.a);
  }
  return tap(uv);
}
vec3 lut(vec3 c){
  float n = uLutP.x; if (n < 2.) return c;
  float b = c.b*(n-1.); float b0 = floor(b); float b1 = min(b0+1., n-1.);
  vec2 xy = vec2(c.r*(n-1.)+0.5, c.g*(n-1.)+0.5);
  vec3 c0 = texture2D(uLut, vec2((b0*n + xy.x)/(n*n), xy.y/n)).rgb;
  vec3 c1 = texture2D(uLut, vec2((b1*n + xy.x)/(n*n), xy.y/n)).rgb;
  return mix(c0, c1, b-b0);
}
vec3 hueRot(vec3 c, float a){
  float s = sin(a), co = cos(a);
  mat3 m = mat3(0.299+0.701*co+0.168*s, 0.299-0.299*co-0.328*s, 0.299-0.3*co+1.25*s,
                0.587-0.587*co+0.330*s, 0.587+0.413*co+0.035*s, 0.587-0.588*co-1.05*s,
                0.114-0.114*co-0.497*s, 0.114-0.114*co+0.292*s, 0.114+0.886*co-0.203*s);
  return m*c;
}
void main(){
  vec2 uv = vUv;
  if (uMirror > 0.5) uv.x = uv.x > 0.5 ? 1.-uv.x : uv.x;
  if (uFish > 0.) { vec2 d = uv-0.5; float r = length(d); uv = 0.5 + d * (1. - uFish*0.6*(1.-r*r*2.)); }
  if (uGlitch > 0.) {
    float row = floor(uv.y*24.); float t = floor(uTime*12.);
    float h = hash(vec2(row, t));
    if (h < uGlitch*0.5) uv.x += (hash(vec2(t,row+3.))-0.5)*0.15*uGlitch;
  }
  if (uPix > 0.) { vec2 cells = max(vec2(4.), (1./uPx) / (uPix*0.6+1.)); uv = (floor(uv*cells)+0.5)/cells; }
  vec4 base = samp(uv);
  vec3 col = base.rgb;
  if (uBlur > 0. || uDir > 0.) {
    vec4 acc = vec4(0.); float tot = 0.;
    for (int i = -6; i <= 6; i++) {
      float fi = float(i);
      vec2 o = uDir > 0. ? vec2(fi*uDir*uPx.x*3., 0.) : vec2(0.);
      acc += samp(uv + o + (uBlur > 0. ? vec2(fi, 0.)*uPx*uBlur*0.35 : vec2(0.)));
      acc += samp(uv + o + (uBlur > 0. ? vec2(0., fi)*uPx*uBlur*0.35 : vec2(0.)));
      acc += samp(uv + o + (uBlur > 0. ? vec2(fi, fi)*uPx*uBlur*0.25 : vec2(0.)));
      tot += 3.;
    }
    base = acc/tot; col = base.rgb;
  }
  if (uDenoise > 0.) {
    // edge-preserving (bilateral) noise reduction, 5x5
    vec3 acc = vec3(0.); float wsum = 0.;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      vec3 c = samp(uv + vec2(float(x), float(y)) * uPx * 1.5).rgb;
      float d = distance(c, base.rgb);
      float w = exp(-d*d / (0.002 + uDenoise*uDenoise*0.03)) * exp(-float(x*x+y*y)/8.);
      acc += c*w; wsum += w;
    }
    col = acc / wsum;
  }
  if (uSharp > 0. || uClar != 0. || uEdge > 0.) {
    float r = 1. + uClar*0.0;
    vec3 n = samp(uv+vec2(0.,uPx.y)*r).rgb, s = samp(uv-vec2(0.,uPx.y)*r).rgb;
    vec3 e = samp(uv+vec2(uPx.x,0.)*r).rgb, w = samp(uv-vec2(uPx.x,0.)*r).rgb;
    vec3 avg = (n+s+e+w)*0.25;
    col += (col-avg) * (uSharp*3. + uClar*2.);
    if (uEdge > 0.) {
      float gx = luma(e)-luma(w), gy = luma(n)-luma(s);
      float ed = clamp(length(vec2(gx,gy))*4., 0., 1.);
      col = mix(col, vec3(1.-ed), uEdge);
    }
  }
  if (uGlow > 0.) {
    vec3 g = vec3(0.);
    for (int i = 0; i < 8; i++) { float a = float(i)*0.785; g += samp(uv + vec2(cos(a),sin(a))*uPx*12.).rgb; }
    g /= 8.; col = 1. - (1.-col)*(1.-g*uGlow*0.8);
  }
  col *= pow(2., uExpo);
  col += uBright*0.4;
  col = (col-0.5)*(1.+uContrast) + 0.5;
  float l = luma(col);
  col += uShad*0.4*(1.-smoothstep(0.,0.5,l));
  col += uHigh*0.4*smoothstep(0.5,1.,l);
  col.r += uTemp*0.15; col.b -= uTemp*0.15; col.g += uTint*0.12;
  if (uHue != 0.) col = hueRot(col, uHue);
  l = luma(col);
  col = mix(vec3(l), col, 1.+uSat);
  float mx = max(col.r,max(col.g,col.b)), mn = min(col.r,min(col.g,col.b));
  col = mix(vec3(l), col, 1. + uVib*(1.-(mx-mn)));
  if (uTeal > 0.) { float ll = luma(col); vec3 tgt = mix(vec3(0.0,0.35,0.4), vec3(1.0,0.65,0.4), ll); col = mix(col, col*0.6+tgt*0.5, uTeal*0.5); }
  if (uBw > 0.) col = mix(col, vec3(luma(col)), uBw);
  if (uSepia > 0.) { vec3 sp = vec3(dot(col,vec3(.393,.769,.189)), dot(col,vec3(.349,.686,.168)), dot(col,vec3(.272,.534,.131))); col = mix(col, sp, uSepia); }
  if (uPoster > 0.) { float lv = mix(24., 4., uPoster); col = floor(col*lv+0.5)/lv; }
  if (uInvert > 0.) col = mix(col, 1.-col, uInvert);
  col = clamp(col, 0., 1.);
  if (uLutP.y > 0.) col = mix(col, lut(col), uLutP.y);
  col = mix(col, col*0.85 + 0.12, uFade);
  if (uVig > 0.) { float d = distance(vUv, vec2(0.5)); col *= 1. - uVig*smoothstep(0.3, 0.85, d); }
  if (uScan > 0.) col *= 1. - uScan*0.25*step(0.5, fract(vUv.y/uPx.y*0.5));
  if (uGrain > 0.) col += (hash(vUv*1000. + fract(uTime)*91.) - 0.5) * uGrain * 0.25;
  float a = base.a;
  if (uKeyP.x > 0.5) {
    vec3 src = base.rgb;
    float cbS = -0.169*src.r-0.331*src.g+0.5*src.b, crS = 0.5*src.r-0.419*src.g-0.081*src.b;
    float cbK = -0.169*uKey.r-0.331*uKey.g+0.5*uKey.b, crK = 0.5*uKey.r-0.419*uKey.g-0.081*uKey.b;
    float d = distance(vec2(cbS,crS), vec2(cbK,crK));
    float k = smoothstep(uKeyP.y*0.5, uKeyP.y*0.5 + uKeyP.z*0.5 + 0.001, d);
    a *= k;
    // spill suppression
    if (k < 1.) { float sp = (col.g - max(col.r,col.b)); if (sp > 0.) col.g -= sp*(1.-k); }
  }
  col = clamp(col, 0., 1.);
  gl_FragColor = vec4(col*a, a);
}`;

const UNIFORMS = ['uTex', 'uLut', 'uPx', 'uCrop', 'uTime', 'uBright', 'uContrast', 'uSat', 'uExpo', 'uHigh', 'uShad', 'uTemp', 'uTint', 'uVib', 'uFade', 'uVig', 'uGrain', 'uSharp', 'uClar', 'uHue', 'uBlur', 'uPix', 'uRgb', 'uMirror', 'uFish', 'uGlitch', 'uBw', 'uSepia', 'uPoster', 'uEdge', 'uScan', 'uGlow', 'uTeal', 'uInvert', 'uDir', 'uDenoise', 'uKey', 'uKeyP', 'uLutP'] as const;

export class GLFx {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGLRenderingContext;
  private u: Record<string, WebGLUniformLocation | null> = {};
  private tex: WebGLTexture;
  private lutTex: WebGLTexture;
  private lutSize = 0;
  readonly maxSize: number;

  constructor() {
    this.canvas = document.createElement('canvas');
    const gl = this.canvas.getContext('webgl', { premultipliedAlpha: true, preserveDrawingBuffer: true, alpha: true });
    if (!gl) throw new Error('WebGL is not available on this device.');
    this.gl = gl;
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Shader error: ' + gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('Shader link error: ' + gl.getProgramInfoLog(prog));
    gl.useProgram(prog);
    for (const n of UNIFORMS) this.u[n] = gl.getUniformLocation(prog, n);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const mk = () => {
      const t = gl.createTexture()!;
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      return t;
    };
    this.tex = mk();
    this.lutTex = mk();
    gl.uniform1i(this.u.uTex, 0);
    gl.uniform1i(this.u.uLut, 1);
  }

  /** Upload a 3D LUT (size N, data N^3 RGB floats 0..1, red fastest). Pass null to clear. */
  setLut(size: number, data: Float32Array | null) {
    const gl = this.gl;
    this.lutSize = data ? size : 0;
    if (!data) return;
    const px = new Uint8Array(size * size * size * 4);
    // layout: width = N*N (blue slices side by side), height = N (green)
    for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) {
      const si = (b * size * size + g * size + r) * 3;
      const di = (g * size * size + b * size + r) * 4;
      px[di] = Math.round(data[si] * 255); px[di + 1] = Math.round(data[si + 1] * 255); px[di + 2] = Math.round(data[si + 2] * 255); px[di + 3] = 255;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.lutTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size * size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Process a source into this.canvas at outW x outH. Draw this.canvas immediately afterwards. */
  render(src: TexImageSource, outW: number, outH: number, p: FxParams, time = 0): HTMLCanvasElement {
    const gl = this.gl;
    outW = Math.max(1, Math.min(Math.round(outW), this.maxSize));
    outH = Math.max(1, Math.min(Math.round(outH), this.maxSize));
    if (this.canvas.width !== outW || this.canvas.height !== outH) { this.canvas.width = outW; this.canvas.height = outH; }
    gl.viewport(0, 0, outW, outH);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    const u = this.u, f = (n: string, v: number) => gl.uniform1f(u[n], v);
    gl.uniform2f(u.uPx, 1 / outW, 1 / outH);
    // crop is given top-left origin; texture is flipped so convert y
    const [cx, cy, cw, ch] = p.crop;
    gl.uniform4f(u.uCrop, cx, 1 - cy - ch, cw, ch);
    f('uTime', time);
    f('uBright', p.bright / 100); f('uContrast', p.contrast / 100); f('uSat', p.sat / 100); f('uExpo', p.expo / 100);
    f('uHigh', p.high / 100); f('uShad', p.shad / 100); f('uTemp', p.temp / 100); f('uTint', p.tint / 100);
    f('uVib', p.vib / 100); f('uFade', p.fade / 100); f('uVig', p.vig / 100); f('uGrain', p.grain / 100);
    f('uSharp', p.sharp / 100); f('uClar', p.clar / 100); f('uHue', (p.hue * Math.PI) / 180);
    f('uBlur', (p.blur / 100) * 12 * Math.max(1, outH / 1080));
    f('uPix', p.pix); f('uRgb', p.rgb); f('uMirror', p.mirror); f('uFish', p.fish); f('uGlitch', p.glitch);
    f('uBw', p.bw); f('uSepia', p.sepia); f('uPoster', p.poster); f('uEdge', p.edge); f('uScan', p.scan);
    f('uGlow', p.glow); f('uTeal', p.teal); f('uInvert', p.invert); f('uDir', p.dir); f('uDenoise', p.denoise);
    gl.uniform3f(u.uKey, p.key[0], p.key[1], p.key[2]);
    gl.uniform3f(u.uKeyP, p.keyOn, p.keySim, p.keySmooth);
    gl.uniform2f(u.uLutP, this.lutSize, this.lutSize ? p.lutAmt : 0);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }
}

let shared: GLFx | null = null;
export function getFx(): GLFx | null {
  if (shared) return shared;
  try { shared = new GLFx(); } catch (e) { console.warn(e); return null; }
  return shared;
}

/** Parse an Adobe/Resolve .cube 3D LUT file. */
export function parseCube(text: string): { size: number; data: Float32Array } {
  let size = 0;
  const vals: number[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('LUT_3D_SIZE')) { size = parseInt(line.split(/\s+/)[1], 10); continue; }
    if (/^[A-Z_]/.test(line)) continue;
    const parts = line.split(/\s+/).map(Number);
    if (parts.length === 3 && parts.every((n) => isFinite(n))) vals.push(...parts);
  }
  if (!size || size < 2 || size > 64) throw new Error('Unsupported LUT: only 3D .cube files up to 64³ are supported.');
  if (vals.length !== size ** 3 * 3) throw new Error('This .cube LUT file is incomplete or corrupted.');
  return { size, data: new Float32Array(vals) };
}

export function hexToRgb01(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
