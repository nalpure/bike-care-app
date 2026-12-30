// Service: every job as a clock, soonest first; a tap opens one with its guide, "Done today" and its history. What a
// check found stands in its job's row. Which rows, which questions and where a job leads: engine/service-page.ts.

import { answerServiced, clearJob, moveDay, undoJob } from '../../../core/garage.js';
import { dayWords, MAX_KM, pastDay } from '../engine/months.js';
import { paceNow, setPace, whenText } from '../engine/rides.js';
import { bikeStatus, STATUS } from '../engine/service.js';
import { clockJobs, leadOf, ridingLine, serviceScreen, type ServiceRow } from '../engine/service-page.js';
import { today } from '../engine/store.js';
import { h, icon, ICON } from '../dom.js';
import { foundText } from './bike-main.js';
import { builtPart, chevron, later, title, type Page, type Part } from './bike-parts.js';

const TONE = { green: 'ok', yellow: 'soon', red: 'due', unknown: 'none' } as const;

export function servicePart(p: Page): Part {
  return builtPart(() => {
    const { app, bike, s } = p;
    const jobs = [...app.c.ix.jobs.values()];
    const screen = serviceScreen(bike, jobs, today(), s.order);
    s.order = screen.rows.map((r) => r.key);
    const status = bikeStatus(bike, jobs, today());
    const check = screen.offerCheck ? app.c.routineCheck() : undefined;
    const unverified = jobs.some((j) => j.service && /^<.*>$/.test(String(j.service.source ?? '')));
    return h('div.bk-part', { 'data-test': 'service' },
      h('div.bk-row', { 'data-test': 'service-head' }, title('Service'),
        h('span.light', { class: STATUS[status].dot, 'data-test': 'service-status' }, h('span.dot', { class: STATUS[status].dot }), STATUS[status].text)),
      screen.askPace ? askPace(p) : null,
      screen.askServiced ? askServiced(p, clockJobs(jobs)) : null,
      h('div', { 'data-test': 'clocks' }, screen.rows.map((r) => clock(p, r))),
      check ? line('Not sure? Check the bike', 'The quick check shows what it needs now', 'service-check', () => app.start({ check: check.id }, bike)) : null,
      line('How much you ride', ridingLine(paceNow(bike), status === 'due' || status === 'stop'), 'riding', () => p.go('riding')),
      unverified ? h('p.bk-fine', 'Test build: the service distances are placeholders and not checked. Follow the maker\'s advice for your bike.') : null,
    );
  });
}

function line(name: string, sub: string, test: string, onclick: () => void): HTMLElement {
  return h('button.bk-line', { 'data-test': test, onclick }, h('span.tx', h('b', name), h('span', sub)), chevron());
}

/** Changes the bike, saves and redraws. */
function change(p: Page, fn: () => void): void {
  fn();
  p.app.store.save();
  p.redraw();
}

// ---------------------------------------------------------------- questions

function askPace(p: Page): HTMLElement {
  const inp = h('input.text', { type: 'number', inputmode: 'numeric', min: 0, max: MAX_KM, placeholder: 'e.g. 150', 'aria-label': 'Kilometres a month, roughly', 'data-test': 'km-month', enterkeyhint: 'done' }) as HTMLInputElement;
  const save = () => {
    const n = Number(inp.value);
    if (inp.value.trim() === '' || !(n >= 0 && n <= MAX_KM)) return p.app.toast(`Enter a distance between 0 and ${MAX_KM} km.`);
    setPace(p.bike, Math.round(n), today());
    p.app.store.save();
    later(p.redraw);
  };
  // leaving the field saves too: the next question is one tap away
  inp.addEventListener('change', save);
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());
  return h('section.bk-ask', { 'data-test': 'ask-pace' },
    h('h2', 'How much do you ride?'), h('p', 'A rough distance is enough. You can change it any time.'),
    h('div.inl', { 'data-test': 'km-line' }, inp, h('span.unit', 'km a month'), h('button.btn.primary', { 'data-test': 'km-save', onclick: () => !inp.value && save() }, 'Save')));
}

function askServiced(p: Page, jobs: string[]): HTMLElement {
  const answer = (day?: string) => change(p, () => answerServiced(p.bike, jobs, day));
  return h('section.bk-ask', { 'data-test': 'ask-serviced' },
    h('h2', 'When was it last serviced?'), h('p', 'The clocks start from that day.'),
    h('div.three', { 'data-test': 'serviced-answers' },
      h('button', { 'data-test': 'serviced-new', onclick: () => answer(today()) }, 'It is new'),
      dateField(p, { cls: 'date', text: 'Pick a day', say: 'Day it was last serviced', test: 'serviced-day', put: (day) => answerServiced(p.bike, jobs, day) }),
      h('button', { 'data-test': 'serviced-unsure', onclick: () => answer() }, 'Not sure')));
}

/**
 * A day from the device's own date picker, shown as text. Browsers report a day while it is still being typed or turned
 * on the wheel, and some keep the field focused after the picker closed: so every full day is stored at once, always from
 * the bike as it was before the first one, and the field stays until the user leaves it (`swap`).
 */
function dateField(p: Page, o: { cls: string; text: string; say: string; test: string; value?: string; pencil?: boolean; put: (day: string) => void }): HTMLElement {
  const inp = h('input', { type: 'date', max: today(), value: o.value, 'aria-label': o.say, 'data-test': o.test }) as HTMLInputElement;
  const { bike } = p;
  let before = '';
  let typing = false;
  inp.addEventListener('keydown', (e) => { if (/^(\d|Arrow|Backspace|Delete)/.test(e.key)) typing = true; });
  inp.addEventListener('click', () => {
    try {
      inp.showPicker();
    } catch {
      /* the field itself still works */
    }
  });
  inp.addEventListener('change', () => {
    if (!pastDay(inp.value, today())) return;
    before ||= JSON.stringify({ done: bike.done, findings: bike.findings });
    Object.assign(bike, JSON.parse(before));
    o.put(inp.value);
    p.app.store.save();
    // a day picked in a picker that closes by itself is final; on an iPhone the picker is still open
    if (!typing && !CSS.supports('-webkit-touch-callout: none')) inp.blur();
    later(p.redraw);
  });
  return h('label', { class: o.cls, 'data-test': `${o.test}-label` }, h('span', o.text), o.pencil ? icon(ICON.pencil) : null, inp);
}

// ---------------------------------------------------------------- one job

function lead(p: Page, r: ServiceRow): ReturnType<typeof leadOf> {
  const c = p.app.c;
  const tutorial = r.item && c.job(r.item.job)?.tutorial;
  const [f] = r.findings;
  const from = f && c.ix.checks.get(f.source)?.inspections.find((x: any) => x.inspect === f.inspection);
  const diagnosis = from?.leads_to?.[f.state]?.diagnosis;
  return leadOf(r, {
    tutorial: c.ix.tutorials.has(tutorial) ? tutorial : undefined,
    diagnosis: c.ix.diagnoses.has(diagnosis) ? diagnosis : undefined,
    check: c.routineCheck()?.id,
  });
}

function clock(p: Page, r: ServiceRow): HTMLElement {
  const { app, s } = p;
  const to = lead(p, r);
  const go = () => to && app.start(to.start, p.bike);
  const open = s.row === r.key;
  const toggle = () => {
    Object.assign(s, { row: open ? null : r.key, history: false, removed: [] });
    p.redraw();
  };
  const { item } = r;
  const found = [...new Set(r.findings.map((f) => foundText(app, f)).filter(Boolean))].join('. ');
  const urgent = r.stop ? 'Do not ride until this is fixed' : r.findings.length ? 'Do this soon' : '';
  const clockKnown = item?.interval !== undefined && item.km !== undefined;
  const bar = h('i');
  if (clockKnown) bar.style.width = `${Math.min(100, (item.km! / item.interval!) * 100)}%`;
  return h('div.clock', { class: r.clock ? TONE[r.clock] : '', 'data-test': `clock-${r.key}` },
    // a finding that names no job has nothing to open here: it leads on at once
    h('button.ck', { 'data-test': `job-${r.key}`, 'aria-expanded': item ? String(open) : undefined, onclick: item ? toggle : go },
      h('span.l1', h('b', item ? app.c.jobTitle(item.job) : found || 'Found while checking'), chevron()),
      urgent ? h(r.stop ? 'span.urgent.stop' : 'span.urgent', { 'data-test': 'urgent' }, urgent) : null,
      item && found ? h('span.found', { 'data-test': 'found' }, found) : null,
      item?.interval ? [
        h('span.bar', bar),
        h('span.l2', { 'data-test': 'when' }, h('span', whenText(item.weeks)), h('span', clockKnown ? `${item.km} of ${item.interval} km` : '')),
      ] : null),
    open && item ? openJob(p, item.job, to, go) : null);
}

function openJob(p: Page, job: string, to: ReturnType<typeof leadOf>, go: () => void): HTMLElement {
  const { bike, s } = p;
  const now = today();
  const days = bike.done[job] ?? [];
  const done = days.includes(now);
  const last = days.at(-1);
  return h('div.open', { 'data-test': 'job-open' },
    h('div.two',
      h('button.go', { 'data-test': 'job-how', onclick: go }, to?.say ?? ''),
      // a switch that stays where it was pressed: pressing it again takes today away
      h(done ? 'button.tick.on' : 'button.tick', { 'aria-pressed': String(done), 'data-test': 'job-done', onclick: () => change(p, () => (done ? undoJob : clearJob)(bike, job, now)) },
        done ? icon(ICON.check) : null, h('span', 'Done today'), done ? h('u', 'Undo') : null)),
    h('button.last', { 'aria-expanded': String(s.history), 'data-test': 'job-last', onclick: () => { s.history = !s.history; s.removed = []; p.redraw(); } },
      h('span', `Last done: ${last ? dayWords(last, now) : 'not known'}`), h('u', s.history ? 'Close' : 'History')),
    s.history ? history(p, job, days, now) : null);
}

function history(p: Page, job: string, days: string[], now: string): HTMLElement {
  const { bike, s } = p;
  const gone = s.removed.filter((r) => r.job === job && !days.includes(r.day)).map((r) => r.day);
  const words = (day: string) => dayWords(day, now).replace(/^t/, 'T');
  const row = (day: string) => {
    if (gone.includes(day)) {
      return h('li.off', { 'data-test': `gone-${day}` }, h('span', words(day)), h('button', { 'data-test': 'put-back', 'data-key': `took-${day}`, onclick: () => change(p, () => clearJob(bike, job, day)) }, 'Put back'));
    }
    const li = h('li', { 'data-test': `day-${day}` },
      dateField(p, {
        cls: 'day', text: words(day), say: `Done on ${dayWords(day, now)}, change the day`, test: 'day', value: day, pencil: true,
        put: (to) => {
          moveDay(bike, job, day, to);
          li.dataset.test = `day-${to}`;
        },
      }),
      h('button', { 'data-test': 'remove', 'data-key': `took-${day}`, 'aria-label': `Remove ${dayWords(day, now)}`, onclick: () => change(p, () => {
        s.removed.push({ job, day });
        undoJob(bike, job, day);
      }) }, 'Remove'));
    return li;
  };
  return h('ul.hist', { 'data-test': 'history' },
    [...days, ...gone].sort().reverse().map(row),
    h('li', { 'data-test': 'add-day-row' }, dateField(p, { cls: 'add', text: 'Add a day', say: 'Another day it was done', test: 'add-day', put: (day) => clearJob(bike, job, day) })));
}
