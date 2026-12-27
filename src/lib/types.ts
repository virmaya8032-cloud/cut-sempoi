// Core data model for Cut Sempoi projects.

export type MediaKind = 'video' | 'image' | 'audio';

export interface MediaMeta {
  id: string;
  name: string;
  kind: MediaKind;
  mime: string;
  size: number;
  width: number;
  height: number;
  duration: number; // seconds (images: 0)
  hasAudio: boolean;
  thumb?: string; // small data URL
}

/** Colour adjustments, all neutral at 0 unless noted. Ranges are -100..100. */
export interface Adjust {
  brightness: number;
  contrast: number;
  saturation: number;
  exposure: number;
  highlights: number;
  shadows: number;
  temperature: number;
  tint: number;
  vibrance: number;
  fade: number; // 0..100
  vignette: number; // 0..100
  grain: number; // 0..100
  sharpen: number; // 0..100
  clarity: number; // -100..100
  hue: number; // -180..180 degrees
  blur: number; // 0..100
  denoise?: number; // 0..100 (photo + enhancer)
}

export const neutralAdjust = (): Adjust => ({
  brightness: 0, contrast: 0, saturation: 0, exposure: 0, highlights: 0, shadows: 0,
  temperature: 0, tint: 0, vibrance: 0, fade: 0, vignette: 0, grain: 0, sharpen: 0,
  clarity: 0, hue: 0, blur: 0,
});

/** intensity 0..100; optional from/to limit the effect to part of the clip (seconds, clip-local). */
export interface EffectRef { id: string; intensity: number; from?: number; to?: number }

export interface ChromaKey { enabled: boolean; color: string; similarity: number; smoothness: number }

export interface Keyframe {
  t: number; // seconds relative to item start
  x?: number; y?: number; scale?: number; rotation?: number; opacity?: number;
}

export interface Transform {
  x: number; // centre, 0..1 of canvas width
  y: number; // centre, 0..1 of canvas height
  scale: number; // 1 = fit
  rotation: number; // degrees
  flipH: boolean;
  flipV: boolean;
  opacity: number; // 0..1
}

export const defaultTransform = (): Transform => ({ x: 0.5, y: 0.5, scale: 1, rotation: 0, flipH: false, flipV: false, opacity: 1 });

export type FitMode = 'fit' | 'fill';
export type BlendMode = 'source-over' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'color-dodge' | 'color-burn' | 'hard-light' | 'soft-light' | 'difference' | 'exclusion';

export interface TransitionRef { type: string; duration: number; intensity: number }

/** Crop rectangle in source-normalised coordinates (0..1). */
export interface CropRect { x: number; y: number; w: number; h: number }
export interface ClipAnim { id: string; dur: number }
export interface ClipMask { shape: 'circle' | 'rect' | 'heart' | 'star' | 'line'; x: number; y: number; size: number; aspect: number; rotation: number; invert: boolean }

export interface Clip {
  id: string;
  mediaId: string;
  /** 'main' clips play back-to-back; 'overlay' clips (PiP) sit at an absolute start time. */
  lane: 'main' | 'overlay';
  start: number; // overlay lane only: timeline seconds
  layer: number; // overlay stacking order
  in: number; // source in point (s)
  out: number; // source out point (s); for images: display duration
  speed: number;
  reverse: boolean;
  volume: number; // 0..2
  muted: boolean;
  fadeIn: number; // audio fade seconds
  fadeOut: number;
  freeze?: number; // if set, clip shows a single source frame at this time
  fit: FitMode;
  crop?: CropRect;
  /** Crop shape chosen for this clip (kept so the Crop tool reopens with it). w/h 0 = free. */
  cropRatio?: { id: string; w: number; h: number };
  /** In/out animation of the clip (applied in preview and export). */
  anim?: { in?: ClipAnim; out?: ClipAnim };
  /** Shape mask: only the inside (or outside, if inverted) of the shape is shown. Values relative to the frame. */
  mask?: ClipMask;
  transform: Transform;
  keyframes: Keyframe[];
  blend: BlendMode;
  adjust: Adjust;
  filter?: string; // preset id
  filterStrength: number; // 0..100
  effects: EffectRef[];
  chroma?: ChromaKey;
  transitionIn?: TransitionRef; // main lane: transition from the previous clip
  blurRegions: BlurRegion[];
  /** Set on the parts made by a speed curve: what the clip was before, so another curve replaces it instead of cutting the parts again. */
  speedCurve?: { group: string; base: SpeedBase };
}
export type SpeedBase = Pick<Clip, 'in' | 'out' | 'speed' | 'keyframes' | 'effects' | 'anim' | 'fadeIn' | 'fadeOut' | 'blurRegions' | 'transitionIn' | 'start'>;

export interface BlurRegion { id: string; x: number; y: number; w: number; h: number; amount: number; shape: 'rect' | 'ellipse'; pixelate: boolean; keyframes: { t: number; x: number; y: number }[] }

export type OverlayKind = 'text' | 'sticker' | 'shape' | 'image';

export interface Overlay {
  id: string;
  kind: OverlayKind;
  start: number;
  duration: number;
  x: number; y: number; // centre 0..1
  scale: number;
  rotation: number;
  opacity: number;
  keyframes: Keyframe[];
  animIn: string; // animation preset id or 'none'
  animOut: string;
  // text / sticker
  text: string;
  font: string;
  size: number; // px relative to 1080-tall canvas
  color: string;
  color2?: string; // gradient end
  stroke: number;
  strokeColor: string;
  shadow: number;
  glow: number;
  bg?: string;
  align: CanvasTextAlign;
  letterSpacing: number;
  lineHeight: number;
  curve: number; // -100..100 arc bend
  bold: boolean;
  italic: boolean;
  // shape
  shape?: 'rect' | 'circle' | 'arrow' | 'line' | 'bubble' | 'star' | 'heart';
  fill?: string;
  w?: number; h?: number; // shape size in px (1080 scale)
  // image
  mediaId?: string;
  // special widgets
  widget?: 'countdown' | 'clock';
}

export interface AudioClip {
  id: string;
  mediaId: string;
  start: number;
  in: number;
  out: number;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  speed: number;
  track: number;
  ducking: boolean; // duck under other audio when voice/clip audio plays
  pan: number; // -1..1
}

export interface Subtitle { id: string; start: number; end: number; text: string }

export interface SubtitleStyle {
  font: string; size: number; color: string; highlight: string; stroke: number; strokeColor: string;
  bg?: string; y: number; style: 'plain' | 'box' | 'karaoke' | 'word';
}

export interface VideoProject {
  id: string;
  kind: 'video';
  /** Last crop shape chosen in this project: new clips are cropped to it automatically. */
  cropRatio?: { id: string; w: number; h: number };
  name: string;
  createdAt: number;
  updatedAt: number;
  width: number;
  height: number;
  fps: number;
  background: string; // colour or 'blur'
  media: MediaMeta[];
  clips: Clip[];
  overlays: Overlay[];
  audio: AudioClip[];
  subtitles: Subtitle[];
  subtitleStyle: SubtitleStyle;
  thumb?: string;
  duration?: number;
  draft?: boolean;
}

export interface PhotoLayer {
  id: string;
  kind: 'image' | 'text' | 'sticker' | 'shape' | 'drawing';
  overlay?: Overlay; // reused for text/sticker/shape/image layers (time fields ignored)
  strokes?: Stroke[];
  visible: boolean;
}

export interface Stroke { color: string; size: number; points: [number, number][]; mode: 'draw' | 'erase' | 'restore' | 'blur' | 'heal' | 'clone' | 'whiten' | 'smooth' | 'redeye' | 'brighten' | 'darken' | 'sharpen'; offset?: [number, number] }

export interface PhotoProject {
  id: string;
  kind: 'photo';
  name: string;
  createdAt: number;
  updatedAt: number;
  mediaId: string;
  media: MediaMeta[];
  width: number; // original
  height: number;
  rotate: 0 | 90 | 180 | 270;
  straighten: number; // degrees -45..45
  flipH: boolean;
  flipV: boolean;
  crop?: CropRect; // after rotation, normalised
  perspective: { h: number; v: number }; // -100..100 keystone
  adjust: Adjust;
  filter?: string;
  filterStrength: number;
  effects: EffectRef[];
  layers: PhotoLayer[];
  retouch: Stroke[]; // brush-based retouching applied before layers
  background?: { mode: 'none' | 'color' | 'blur' | 'transparent'; color: string; mask?: string; imageId?: string };
  canvas?: { w: number; h: number; color: string }; // canvas resize
  thumb?: string;
}

export type Project = VideoProject | PhotoProject;

export interface ExportRecord {
  id: string;
  name: string;
  mime: string;
  size: number;
  createdAt: number;
  width?: number;
  height?: number;
  duration?: number;
  fps?: number;
  thumb?: string;
}
