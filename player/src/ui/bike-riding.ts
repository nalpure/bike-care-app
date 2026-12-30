// How much you ride: a bar per month and one for "From now". A tap chooses a month, a swipe several; the stepper below
// sets them. What a finger chooses and how months read: engine/months.ts. The graph stays in place while it is used, so
// a swipe, a number being typed and the bars' glide go on.

import { chooseColumns, choiceName, columnName, FROM_NOW, MAX_KM, monthColumns, stepKm } from '../engine/months.js';
import { paceNow, setMonth, setPace, whenText } from '../engine/rides.js';
import { serviceRows } from '../engine/service-page.js';
import { today } from '../engine/store.js';
import { h, icon, ICON } from '../dom.js';
import { title, type Page, type Part } from './bike-parts.js';

/** The tallest bar (px), and the distance it stands for at least. */
const TALL = 104;
const FULL_KM = 400;

export function ridingPart(p: Page): Part {
  const { app, s } = p;
  const known = () => paceNow(p.bike) !== undefined;
  const months = () => monthColumns(p.bike, today());
  const kmOf = (i: number): number | undefined => (i === FROM_NOW ? paceNow(p.bike) : months()[i].km);

  const cols = Array.from({ length: FROM_NOW + 1 }, (_, i) =>
    h(i === FROM_NOW ? 'button.col.next' : 'button.col', { type: 'button', 'data-test': `month-${i}` }, h('em'), h('i'), h('span')));
  const graph = h('div.graph', { role: 'group', 'aria-label': 'Kilometres per month', 'data-test': 'graph' }, cols);
  const hint = h('p.bk-hint', { 'data-test': 'riding-hint' });
  const due = h('ul.bk-due', { 'data-test': 'riding-due' });
  const name = h('h2', { 'data-test': 'riding-chosen' });
  const unit = h('span');
  const inp = h('input', { type: 'number', inputmode: 'numeric', min: 0, max: MAX_KM, 'data-test': 'riding-km', enterkeyhint: 'done' }) as HTMLInputElement;
  const minus = h('button.pm', { 'data-test': 'riding-less', onclick: () => step(-1) }, icon(ICON.minus));
  const plus = h('button.pm', { 'data-test': 'riding-more', onclick: () => step(1) }, icon(ICON.plus));

  const draw = () => {
    const ms = months();
    if (!known()) s.chosen = [FROM_NOW];
    hint.textContent = known() ? 'Tap a month to correct it. Swipe across to choose several.' : 'First say what you ride from now on. Then you can correct single months.';
    const top = Math.max(FULL_KM, ...cols.map((_, i) => kmOf(i) ?? 0));
    cols.forEach((c, i) => {
      const km = kmOf(i);
      const [num, bar, text] = [...c.children] as HTMLElement[];
      num.textContent = km === undefined ? '–' : String(km);
      bar.style.height = `${Math.max(4, ((km ?? 0) / top) * TALL)}px`;
      text.textContent = columnName(ms, i);
      c.setAttribute('aria-pressed', String(s.chosen.includes(i)));
      c.setAttribute('aria-label', `${choiceName(ms, [i])}, ${km === undefined ? 'not known' : `${km} km`}`);
      (c as HTMLButtonElement).disabled = !known() && i !== FROM_NOW;
    });
    const chosen = choiceName(ms, s.chosen);
    name.textContent = chosen;
    unit.textContent = s.chosen.length > 1 ? 'km each month' : ms[s.chosen[0]]?.soFar ? 'km so far' : 'km a month';
    inp.setAttribute('aria-label', `${chosen}, kilometres`);
    minus.setAttribute('aria-label', `${chosen}: 50 km less`);
    plus.setAttribute('aria-label', `${chosen}: 50 km more`);
    due.replaceChildren(...serviceRows(p.bike, [...app.c.ix.jobs.values()], today()).filter((r) => r.clock).map((r) =>
      h('li', { class: r.clock }, h('span.dot', { class: r.clock }), h('span', `${app.c.jobTitle(r.key)}: ${whenText(r.item!.weeks).toLowerCase()}`))));
  };
  /** The number of the chosen months in the field; months that differ show "mixed". */
  const show = () => {
    const kms = new Set(s.chosen.map(kmOf));
    const [km] = kms;
    inp.value = kms.size === 1 && km !== undefined ? String(km) : '';
    inp.placeholder = kms.size > 1 ? 'mixed' : '0';
    inp.style.width = kms.size > 1 ? '76px' : `${(inp.value || '0').length + 0.6}ch`;
  };

  const put = (km: number) => {
    for (const i of s.chosen) {
      if (i === FROM_NOW) setPace(p.bike, km, today());
      else setMonth(p.bike, months()[i].ym, km, today());
    }
    app.store.save();
    draw();
    show();
  };
  const step = (dir: 1 | -1) => put(stepKm(Math.max(...s.chosen.map((i) => kmOf(i) ?? 0)), dir));
  const typed = () => {
    if (inp.value === '' && !inp.validity.badInput) return show();
    const km = Number(inp.value);
    if (inp.validity.badInput || !(km >= 0 && km <= MAX_KM)) {
      app.toast(`Enter a distance between 0 and ${MAX_KM} km.`);
      return show();
    }
    put(Math.round(km));
  };
  inp.addEventListener('focus', () => inp.select());
  inp.addEventListener('change', typed);
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());

  const choose = (from: number, to: number) => {
    // a number typed for the months chosen before belongs to them: the finger goes down before the field is left
    if (document.activeElement === inp) inp.blur();
    s.chosen = chooseColumns(from, to, known());
    draw();
    show();
  };
  const at = (e: PointerEvent) => {
    const r = graph.getBoundingClientRect();
    return Math.max(0, Math.min(FROM_NOW, Math.floor(((e.clientX - r.left) / r.width) * cols.length)));
  };
  let start = -1;
  let last = -1;
  graph.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0) return;
    start = last = at(e);
    graph.setPointerCapture(e.pointerId);
    choose(start, start);
  });
  graph.addEventListener('pointermove', (e) => {
    if (start < 0 || at(e) === last) return;
    last = at(e);
    choose(start, last);
  });
  for (const type of ['pointerup', 'pointercancel']) graph.addEventListener(type, () => { start = -1; });
  // the keys choose one column, with Shift all up to it; a screen reader's tap comes as a click without a pointer
  const pressed = (e: Event, upTo: boolean) => {
    const i = cols.indexOf((e.target as HTMLElement).closest<HTMLElement>('.col')!);
    if (i >= 0) choose(upTo && !s.chosen.includes(FROM_NOW) ? Math.min(...s.chosen) : i, i);
  };
  graph.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    pressed(e, e.shiftKey);
  });
  graph.addEventListener('click', (e) => e.detail === 0 && pressed(e, false));

  const update = () => {
    draw();
    if (document.activeElement !== inp) show();
  };
  update();
  return {
    el: h('div.bk-part.bk-riding', { 'data-test': 'riding-page' }, title('How much you ride'), hint, graph,
      h('section.edit',
        h('div.bk-row', name, h('button.bk-text', { 'data-test': 'riding-zero', onclick: () => put(0) }, 'Set to 0')),
        h('div.step', minus, h('label', inp, unit), plus)),
      due),
    update,
  };
}
