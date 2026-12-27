// Keeps the last errors on this device so the owner can copy them into a bug report.
// Stored only in this browser (localStorage); nothing is sent anywhere.
const KEY = 'cs-error-log';
const MAX = 30;

export interface ErrorEntry { at: string; where: string; msg: string }

export function readErrors(): ErrorEntry[] {
  try { return JSON.parse(localStorage.getItem(KEY) || '[]') as ErrorEntry[]; } catch { return []; }
}
export function clearErrors() { localStorage.removeItem(KEY); }

export function logError(where: string, err: unknown) {
  const msg = err instanceof Error ? `${err.name}: ${err.message}${err.stack ? '\n' + err.stack.split('\n').slice(0, 4).join('\n') : ''}` : String(err);
  const list = readErrors();
  list.unshift({ at: new Date().toISOString(), where, msg: msg.slice(0, 1500) });
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* storage full */ }
}

export function deviceInfo() {
  const n = navigator as Navigator & { deviceMemory?: number };
  return [
    `App: Cut Sempoi v${__APP_VERSION__} (${__BUILD_DATE__})`,
    `Browser: ${navigator.userAgent}`,
    `Screen: ${screen.width}x${screen.height} @${devicePixelRatio}x`,
    `Memory: ${n.deviceMemory ? n.deviceMemory + ' GB' : 'unknown'}`,
    `WebCodecs video: ${'VideoEncoder' in window ? 'yes' : 'no'} · audio: ${'AudioEncoder' in window ? 'yes' : 'no'} · MediaRecorder: ${'MediaRecorder' in window ? 'yes' : 'no'}`,
  ].join('\n');
}

export function installErrorLog() {
  window.addEventListener('error', (e) => logError('page', e.error ?? e.message));
  window.addEventListener('unhandledrejection', (e) => logError('promise', e.reason));
}
