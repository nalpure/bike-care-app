// Geometry: one measure per page (`Content.measures`), turned by a swipe on the text or over the bike, by the arrows,
// the dots and the arrow keys. The bike holds still and the 3D view draws the open measure on it (stage/bike-page.ts).
// The pages stay in place at a redraw: a swipe or a number being typed goes on.

import { fitProblem, fittingValue, numberProblem } from '../engine/bikes.js';
import { geometryNote, shownValue } from '../engine/systems.js';
import { h, icon, ICON } from '../dom.js';
import { label, later, source, title, type Page, type Part } from './bike-parts.js';

export interface GeometryPart extends Part {
  /** turns to the page `by` pages on */
  turn(by: number): void;
}

export function geometryPart(p: Page): GeometryPart {
  const { app, s } = p;
  const all = app.c.measures();
  const say = (values: Page['known']['values']) => {
    const missing = all.filter((m) => values[m.key] === undefined).length;
    note.textContent = p.picture ? geometryNote(app.stage.drawnGeometry?.(values).asTyped ?? true, missing) : '';
  };
  const pages = all.map((m) => measurePage(p, m, say));
  const strip = h('div.pages', { tabindex: 0, role: 'group', 'aria-label': 'Measures, one per page', 'data-test': 'measures' }, pages.map((x) => x.el));
  const note = h('p.bk-note', { role: 'status', 'data-test': 'geometry-note' });
  const prev = h('button.arrow', { 'aria-label': 'Previous measure', 'data-test': 'measure-prev', onclick: () => turn(-1) }, icon(ICON.back)) as HTMLButtonElement;
  const next = h('button.arrow', { 'aria-label': 'Next measure', 'data-test': 'measure-next', onclick: () => turn(1) }, icon(ICON.chevron)) as HTMLButtonElement;
  const dots = all.map((m, i) => h('button', { 'aria-label': label(app, m.key), 'data-test': `dot-${m.key}`, onclick: () => open(i) }));
  /** the page the strip is on its way to, so two quick taps on an arrow turn two pages */
  let goal: number | null = null;
  let width = 0;

  const open = (i: number) => {
    goal = Math.max(0, Math.min(all.length - 1, i));
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    strip.scrollTo({ left: goal * strip.clientWidth, behavior: still ? 'instant' : 'smooth' });
  };
  const turn = (by: number) => open((goal ?? s.measure) + by);
  const mark = () => {
    dots.forEach((d, i) => d.setAttribute('aria-pressed', String(i === s.measure)));
    prev.disabled = s.measure === 0;
    next.disabled = s.measure === all.length - 1;
  };
  strip.addEventListener('scroll', () => {
    const w = strip.clientWidth;
    // a new width (the phone was turned) moves the pages, not the finger: `shown` puts the open one back
    if (!strip.isConnected || !w || w !== width) return;
    const i = Math.max(0, Math.min(all.length - 1, Math.round(strip.scrollLeft / w)));
    if (goal !== null && Math.abs(strip.scrollLeft - goal * w) < 2) goal = null;
    if (i === s.measure) return;
    s.measure = i;
    mark();
    p.drawStage();
  });
  for (const type of ['touchstart', 'wheel']) strip.addEventListener(type, () => { goal = null; }, { passive: true });
  strip.addEventListener('keydown', (e) => {
    const by = e.target !== strip ? 0 : e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    turn(by);
  });

  const update = () => {
    for (const x of pages) x.draw();
    say(p.known.values);
  };
  update();
  mark();
  return {
    el: h('div.bk-part.bk-geometry', { 'data-test': 'geometry' }, h('div.sr', title('Geometry')), strip, note, h('div.nav', prev, h('div.pips', dots), next)),
    update,
    turn,
    shown() {
      width = strip.clientWidth;
      strip.scrollTo({ left: s.measure * width, behavior: 'instant' });
    },
  };
}

/** `say`: brings the note about the picture up to date with these values */
function measurePage(p: Page, m: any, say: (values: Page['known']['values']) => void): { el: HTMLElement; draw(): void } {
  const { app } = p;
  const { key, measure, min, max } = m;
  const why = h('p.bk-why', { role: 'alert', 'data-test': 'measure-error', hidden: true });
  const from = h('p.bk-from');
  const value = h('div.val');
  const dot = h('i');
  const unit = m.unit === 'deg' ? 'degrees' : m.unit;
  const slider = h('input', {
    type: 'range', min, max, step: m.unit === 'deg' ? 0.1 : 1, 'aria-label': `${label(app, key)} in ${unit}`, 'data-test': `slide-${key}`,
  }) as HTMLInputElement;
  const scale = h('div.scale', slider, dot, h('span', app.c.t(measure.low)), h('span', app.c.t(measure.high)));
  /** the number under the finger, not stored yet */
  let sliding: number | null = null;
  let field: HTMLInputElement | null = null;

  const place = (v: number) => { dot.style.left = `${Math.max(0, Math.min(1, (v - min) / (max - min))) * 100}%`; };

  // While it slides only the knob, the number and the picture move; the slider's own value stays the finger's, also where
  // the knob stops short of it: a value written into it now would cost the browser's `change` at the end.
  const slide = () => {
    const to = Number(slider.value);
    const v = fittingValue(p.known.values, key, to);
    field = null;
    sliding = v;
    scale.classList.add('sliding');
    place(v);
    dot.classList.remove('none');
    slider.setAttribute('aria-valuetext', shownValue(app.c, key, v));
    number(shownValue(app.c, key, v));
    from.textContent = '';
    why.textContent = v === to ? '' : fitProblem(p.known.values, key, to, (k) => label(app, k));
    why.hidden = v === to;
    p.drawStage(v);
    say({ ...p.known.values, [key]: v });
  };
  /** The finger lifted, or a key was pressed: the number is kept. Runs twice after a finger (`pointerup`, `change`). */
  const letGo = () => {
    if (sliding === null) return;
    const v = sliding;
    const reason = why.hidden ? '' : why.textContent;
    sliding = null;
    scale.classList.remove('sliding');
    // (a knob put back where it was tells the bike nothing new)
    if (v !== p.known.values[key]) p.set(key, v);
    else p.redraw();
    why.textContent = reason;
    why.hidden = !reason;
  };
  slider.addEventListener('input', slide);
  slider.addEventListener('change', letGo);
  // the browser says no `change` when the knob is back where it began
  for (const type of ['pointerup', 'pointercancel']) slider.addEventListener(type, () => later(letGo));

  const number = (text: string) => value.replaceChildren(h('span', label(app, key)), h('button.num', { 'data-test': `value-${key}`, onclick: type }, text));

  const draw = () => {
    const v = p.known.values[key];
    // a number not known: a grey knob where the bike is drawn, to be pulled to where it belongs (no picture: in the middle)
    const at = v !== undefined ? Number(v) : (p.picture ? app.stage.drawnGeometry?.(p.known.values).numbers[key] : undefined) ?? (min + max) / 2;
    dot.classList.toggle('none', v === undefined);
    if (sliding === null) {
      place(at);
      slider.value = String(at);
      slider.setAttribute('aria-valuetext', v === undefined ? 'Not known' : shownValue(app.c, key, v));
    }
    from.textContent = field ? source(p, key) : '';
    if (field) return;
    why.hidden = true;
    if (sliding === null) number(v === undefined ? 'Add' : shownValue(app.c, key, v));
  };

  const type = () => {
    const v = p.known.values[key];
    const inp = h('input', {
      type: 'number', inputmode: 'decimal', step: 'any', value: v === undefined ? '' : String(v), enterkeyhint: 'done',
      'aria-label': `${label(app, key)} in ${unit}`, 'data-test': `type-${key}`,
    }) as HTMLInputElement;
    field = inp;
    value.replaceChildren(h('span', label(app, key)), inp);
    const before = inp.value;
    const close = () => {
      field = null;
      draw();
    };
    /** false: the number cannot be right; the field stays, with the reason */
    const save = (): boolean => {
      const raw = inp.value.trim();
      if (!inp.validity.badInput && raw === before) {
        close();
        return true;
      }
      const n = Number(raw);
      const problem = !raw && !inp.validity.badInput ? null
        : numberProblem(m, raw ? n : NaN) ?? fitProblem(p.known.values, key, n, (k) => label(app, k));
      if (problem) {
        why.textContent = problem;
        why.hidden = false;
        return false;
      }
      field = null;
      p.set(key, raw ? n : undefined);
      return true;
    };
    inp.addEventListener('blur', () => field === inp && save());
    inp.addEventListener('input', () => { why.hidden = true; });
    inp.addEventListener('keydown', (e) => {
      const done = e.key === 'Enter' ? save() : e.key === 'Escape';
      // the focus goes to the button below: the same press must not click it
      if (e.key === 'Enter') e.preventDefault();
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
      if (done) value.querySelector('button')?.focus({ preventScroll: true });
    });
    draw();
    inp.focus({ preventScroll: true });
    inp.select();
  };

  draw();
  return {
    el: h('section.pg', { 'data-test': `measure-${key}` },
      h('h2', app.c.t(measure.feel)), value, from,
      // the reason below the slider: above, it would push the knob away from the finger
      scale, why,
      h('p.say', app.c.t(measure.text))),
    draw,
  };
}
