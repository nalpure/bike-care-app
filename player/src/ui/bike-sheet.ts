// The sheet from below that asks for one fact of the bike: its answers with a tick, short numbers side by side, or a
// field; how to find out, and where a known value came from. The bike above stays in view. A question whose answers
// have a place on the bike wears the numbers of the dots there (Stage.spotsFor).

import { answerParts, answerWay } from '../engine/systems.js';
import { numberProblem } from '../engine/bikes.js';
import type { Value } from '../../../core/conditions.js';
import { h, icon, ICON } from '../dom.js';
import { label, source, type Page } from './bike-parts.js';

export function sheetContent(p: Page, key: string, close: () => void): HTMLElement {
  const c = p.app.c;
  const f = c.fact(key) ?? { key };
  const { way, values } = answerWay(f, c.factValues(key), c);
  const from = source(p, key);
  return h('div.in', { 'data-test': `sheet-${key}` },
    sheetHead(label(p.app, key), close),
    values.length ? answers(p, key, values, way === 'numbers') : field(p, key, f, way === 'number'),
    from ? h('div.bk-row.src', { 'data-test': 'sheet-source' },
      h('span', { 'data-test': `src-${key}` }, from),
      p.bike.facts[key] !== undefined ? h('button.bk-text', { 'data-test': 'fact-clear', onclick: () => p.set(key, undefined) }, 'Clear') : null) : null,
    f.help ? h('details.bk-how', { 'data-test': 'sheet-help' }, h('summary', 'How do I find out?'), h('p', c.t(f.help))) : null,
  );
}

export const sheetHead = (title: string, close: () => void): HTMLElement => h('div.bk-row', { 'data-test': 'sheet-head' }, h('h2', { id: 'sheet-title' }, title),
  h('button.bk-x', { 'aria-label': 'Close', 'data-test': 'sheet-close', onclick: close }, icon(ICON.close)));

/** `pick`: what a tap on an answer does; without it the bike keeps the answer. */
export function answers(p: Page, key: string, values: Value[], numbers: boolean, pick = (v: Value) => p.set(key, v)): HTMLElement {
  const spots = p.spots(key);
  const cur = p.known.values[key];
  return h(numbers ? 'div.bk-answers.numbers' : 'div.bk-answers', { role: 'group', 'aria-labelledby': 'sheet-title', 'data-test': 'answers' }, values.map((v) => {
    const on = String(cur) === String(v);
    const [text, remark] = answerParts(p.app.c.valueText(key, v));
    const n = spots.indexOf(String(v)) + 1;
    return h('button', { 'aria-pressed': String(on), 'data-test': `fact-${key}-${v}`, onclick: () => pick(v) },
      n ? h('i.bk-nr', String(n)) : null,
      h('span.tx', h('b', text), remark ? h('span', remark) : null),
      on && !numbers ? icon(ICON.check) : null);
  }));
}

function field(p: Page, key: string, f: any, number: boolean): HTMLElement {
  const cur = p.known.values[key];
  const why = h('p.bk-why', { role: 'alert', 'data-test': 'fact-error', hidden: true });
  const inp = h('input.text', {
    value: cur === undefined ? '' : String(cur), type: number ? 'number' : 'text', inputmode: number ? 'decimal' : undefined, step: number ? 'any' : undefined,
    maxlength: number ? undefined : 60, 'aria-label': label(p.app, key), 'data-test': `fact-${key}`, enterkeyhint: 'done',
  }) as HTMLInputElement;
  const save = () => {
    const raw = inp.value.trim();
    const problem = !number ? null : raw || inp.validity.badInput ? numberProblem(f, raw ? Number(raw) : NaN) : null;
    if (problem) {
      why.textContent = problem;
      why.hidden = false;
      inp.focus();
      return;
    }
    // the sheet closes: a field still in use would keep it
    inp.blur();
    p.set(key, raw === '' ? undefined : number ? Number(raw) : raw);
  };
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    // the sheet closes and the focus goes back to its row: the same press must not open it again
    e.preventDefault();
    save();
  });
  inp.addEventListener('input', () => { why.hidden = true; });
  return h('div.bk-field', { 'data-test': 'field' }, h('div.inl', { 'data-test': 'field-line' }, inp, number && f.unit ? h('span.unit', f.unit) : null, h('button.btn.primary', { onclick: save, 'data-test': 'fact-save' }, 'Save')), why);
}

/** Pulling the sheet down closes it; it follows the finger, and springs back when that was not far enough. */
export function pullDown(sheet: HTMLElement, close: () => void): void {
  let from: { x: number; y: number; t: number } | null = null;
  let pulled = 0;
  const place = (y: number, glide: boolean) => {
    sheet.style.transition = glide ? 'transform .18s ease-out' : 'none';
    sheet.style.transform = y ? `translateY(${y}px)` : '';
  };
  sheet.addEventListener('touchstart', (e) => {
    const t = e.touches[0];
    pulled = 0;
    // a sheet scrolled down first scrolls back up
    from = e.touches.length === 1 && sheet.scrollTop <= 0 ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null;
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (!from) return;
    const t = e.touches[0];
    const dy = t.clientY - from.y;
    if (!pulled && (dy < 8 || Math.abs(t.clientX - from.x) > dy)) {
      if (dy < -8 || Math.abs(t.clientX - from.x) > 8) from = null;
      return;
    }
    e.preventDefault();
    pulled = Math.max(1, dy);
    place(pulled, false);
  }, { passive: false });
  const end = (e: TouchEvent) => {
    if (!from || !pulled) return;
    const quick = pulled > 30 && pulled / Math.max(1, e.timeStamp - from.t) > 0.5;
    from = null;
    if (e.type === 'touchend' && (pulled > 90 || quick)) {
      place(0, false);
      close();
    } else place(0, true);
  };
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
}
