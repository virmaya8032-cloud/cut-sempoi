// Shared UI building blocks.
import { isValidElement, useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n';
import { X } from 'lucide-react';
import { useToast } from '../store/app';

export function Btn({ children, onClick, kind = 'ghost', disabled, title, className = '', type = 'button' }: {
  children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger' | 'soft'; disabled?: boolean; title?: string; className?: string; type?: 'button' | 'submit';
}) {
  const k = {
    primary: 'bg-gradient-to-r from-volt to-turq text-white font-semibold shadow-glow hover:brightness-110',
    ghost: 'bg-transparent hover:bg-white/5 text-white/90',
    soft: 'bg-ink-700 hover:bg-ink-600 text-white/90',
    danger: 'bg-red-500/90 hover:bg-red-500 text-white',
  }[kind];
  return (
    <button type={type} title={title} aria-label={title} disabled={disabled} onClick={onClick}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm transition active:scale-[.97] disabled:opacity-40 disabled:pointer-events-none ${k} ${className}`}>
      {children}
    </button>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, unit = '', onReset, display }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string; onReset?: () => void;
  /** Text shown as the value (e.g. "1.50x" for a log-scale slider). The label itself never repeats the value. */
  display?: string;
}) {
  const shown = display ?? `${Number.isInteger(step) ? Math.round(value) : value.toFixed(2)}${unit}`;
  return (
    <label className="block py-1.5">
      <div className="flex justify-between text-xs text-white/70 mb-1">
        <span>{label}</span>
        {onReset
          ? <button type="button" className="tabular-nums hover:text-turq px-3 py-2 -mx-3 -my-2" onDoubleClick={onReset} onClick={(e) => e.preventDefault()} title="Double-tap to reset">{shown}</button>
          : <span className="tabular-nums">{shown}</span>}
      </div>
      <input type="range" aria-label={label} aria-valuetext={shown} min={min} max={max} step={step} value={value} onChange={(e) => onChange(parseFloat(e.target.value))} className="cs-range w-full" />
    </label>
  );
}

// ---------------------------------------------------------------- accessible modal dialog
// Rendered in a portal on <body>. While open: the app (#root) and any lower dialogs are inert
// (not clickable, not focusable, hidden from screen readers), focus moves into the dialog and
// Tab / Shift+Tab cycle inside it. Escape closes only the top dialog. On close, focus returns to
// the control that opened it, or, if that control is gone (the dialog opened a new page), to the
// new page's heading.
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
const modalStack: HTMLElement[] = [];
function focusables(el: HTMLElement) {
  return Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => !n.closest('[inert]') && n.getClientRects().length > 0);
}
function syncInert() {
  const root = document.getElementById('root');
  if (root) root.inert = modalStack.length > 0;
  modalStack.forEach((m, i) => { m.inert = i !== modalStack.length - 1; });
}
function restoreFocus(trigger: Element | null) {
  if (trigger instanceof HTMLElement && trigger.isConnected && !trigger.closest('[inert]')) { trigger.focus(); return; }
  let tries = 0;
  const step = () => {
    if (modalStack.length) return; // another dialog took over
    const h = document.querySelector<HTMLElement>('#root h1[tabindex="-1"]') ?? document.querySelector<HTMLElement>('#root h1');
    if (h) { if (!h.hasAttribute('tabindex')) h.tabIndex = -1; h.focus(); return; }
    if (tries++ < 60) requestAnimationFrame(step); // lazy page still loading
  };
  requestAnimationFrame(step);
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const titleId = useId();
  const t = useT();
  useEffect(() => {
    if (!open) return;
    const el = ref.current;
    if (!el) return;
    const trigger = document.activeElement;
    modalStack.push(el);
    syncInert();
    const first = focusables(el.querySelector<HTMLElement>('[data-modal-body]') ?? el)[0] ?? focusables(el)[0] ?? el;
    first.focus();
    const onKey = (e: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== el) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRef.current(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables(el);
      if (!f.length) { e.preventDefault(); el.focus(); return; }
      const i = f.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0)) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && (i === -1 || i === f.length - 1)) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const i = modalStack.indexOf(el);
      if (i >= 0) modalStack.splice(i, 1);
      el.inert = false;
      syncInert();
      if (modalStack.length) (focusables(modalStack[modalStack.length - 1])[0] ?? modalStack[modalStack.length - 1]).focus();
      else restoreFocus(trigger);
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div ref={ref} className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm animate-fadein" onClick={() => closeRef.current()}>
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} onClick={(e) => e.stopPropagation()}
        className={`w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-md'} max-h-[90vh] overflow-auto rounded-t-3xl sm:rounded-3xl bg-ink-800 border border-white/10 p-5 animate-slideup outline-none safe-bottom`}>
        <div className="flex items-center justify-between mb-4">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          <Btn title={t('Close')} onClick={() => closeRef.current()}><X size={18} /></Btn>
        </div>
        <div data-modal-body>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-ink-900 p-1">
      {options.map((o) => (
        <button key={String(o.v)} type="button" onClick={() => onChange(o.v)}
          className={`flex-1 rounded-lg px-2 py-1.5 text-xs whitespace-nowrap transition ${o.v === value ? 'bg-gradient-to-r from-turq/90 to-volt/90 text-ink-950 font-semibold' : 'text-white/70 hover:bg-white/5'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toasts() {
  const toasts = useToast((s) => s.toasts);
  const tt = useT();
  return createPortal(
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 w-[92%] max-w-md pointer-events-none" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`rounded-xl px-4 py-3 text-sm shadow-lg animate-slideup border ${t.kind === 'error' ? 'bg-red-950 border-red-500/50' : t.kind === 'ok' ? 'bg-ink-800 border-turq/50' : 'bg-ink-800 border-white/10'}`}>
          {tt(t.msg)}
        </div>
      ))}
    </div>,
    document.body,
  );
}

export function Progress({ value, label, eta, onCancel }: { value: number; label: string; eta?: string; onCancel?: () => void }) {
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-sm"><span>{label}</span><span className="tabular-nums">{Math.floor(value * 100)}%</span></div>
      <div className="h-2 rounded-full bg-ink-900 overflow-hidden"><div className="h-full bg-gradient-to-r from-turq to-volt transition-[width]" style={{ width: `${value * 100}%` }} /></div>
      <div className="flex justify-between items-center text-xs text-white/60">
        <span>{eta ?? ''}</span>
        {onCancel && <Btn kind="soft" onClick={onCancel}>Cancel</Btn>}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  // A <label> only for a single form control; groups of buttons get role="group" so each button keeps its own name.
  const single = isValidElement(children) && typeof children.type === 'string' && ['input', 'select', 'textarea'].includes(children.type);
  if (single) return <label className="block py-1.5"><div className="text-xs text-white/70 mb-1">{label}</div>{children}</label>;
  return <div role="group" aria-label={label} className="block py-1.5"><div className="text-xs text-white/70 mb-1">{label}</div>{children}</div>;
}

export const inputCls = 'w-full rounded-xl bg-ink-900 border border-white/10 px-3 py-2 text-sm outline-none focus:border-turq/60';
