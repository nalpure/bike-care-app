// The screens of a tutorial's part phase (core/journey.ts: find-part, part-look, part-stop) and their sheets
// (`App.overlay` part). What is found, asked and covered is decided in core (`Journey.partAnswer`); this file says it
// and draws it. What is special about the part itself (where it hangs, how to count) comes from the bundle (`part_texts`).

import type { Answer, Evidence } from '../../../core/find-part.js';
import type { Journey, Screen } from '../../../core/journey.js';
import type { ComponentEntry, FamilyEntry } from '../../../core/known.js';
import { BIKE_PLACES, PART_DRAWINGS, SPROCKETS_BEHIND, type Mark } from '../../../catalog/part-drawings.js';
import type { App } from './app.js';
import { screenWith, top } from './flow.js';
import { h, icon, ICON } from '../dom.js';

type Find = Extract<Screen, { kind: 'find-part' }>;
type Look = Extract<Screen, { kind: 'part-look' }>;
type Stop = Extract<Screen, { kind: 'part-stop' }>;
/** list: the parts the guide covers; checked: how; photo: nothing can be read; ask: a message to someone who knows */
export type PartSheet = 'list' | 'checked' | 'photo' | 'ask';

// ---------------------------------------------------------------- the lists behind the screens

/** The bundle's texts about the part (content/part-words.yaml, texts). */
const texts = (app: App): Record<string, any> => app.c.bundle.part_texts;
const fillN = (s: string, n: number | string) => s.replace('{n}', String(n));

/** The job of the open tutorial and its slot. */
function jobOf(app: App): { id: string; title: string; slot: string } | null {
  const job = app.c.job(app.c.ix.tutorials.get(app.journey?.flowId ?? '')?.job ?? '');
  return job?.part ? { id: job.id, title: job.title, slot: job.part } : null;
}

const partsOf = (app: App, slot: string, ids: string[]): ComponentEntry[] => app.c.partData(slot).parts.filter((p) => ids.includes(p.id));
const shortName = (p: ComponentEntry) => [p.brand, p.words?.[0]].filter(Boolean).join(' ') || p.name;

/** "SRAM SX Eagle RD-SX-1-B1" for one part, "Shimano SLX" or "Shimano Deore or Deore XT" for several. */
function nameOf(parts: ComponentEntry[]): string {
  if (parts.length === 1) return parts[0]!.name;
  const names = [...new Set(parts.map(shortName))];
  const brand = parts[0]?.brand;
  return names.length > 2 ? `One of ${parts.length} parts`
    : names.map((n, i) => (i && brand && parts.every((p) => p.brand === brand) ? n.slice(brand.length + 1) : n)).join(' or ');
}

// ---------------------------------------------------------------- the drawing

/** An inline picture of the catalog's own strings and numbers, never of a text from the content. No label: the words beside it say it all. */
function picture(box: string, inside: string, label: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', box);
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = inside;
  return svg;
}

/**
 * The family's drawing; `marks`: its look points, numbered from 1; `zoom`: only what is around this one point, ringed;
 * `which`: in the flow's colour, "this is the part meant"; `inset`: a small picture in its free corner.
 */
function drawing(slot: string, d: FamilyEntry['drawing'], opts: { marks?: string[]; zoom?: string; which?: boolean; inset?: HTMLElement; caption?: string; label: string }): HTMLElement | null {
  const p = PART_DRAWINGS[slot];
  if (!p) return null;
  const place = (at: string): Mark | undefined => {
    const m = (p.marks as Record<string, Mark | Record<string, Mark>>)[at];
    return Array.isArray(m) ? m : m?.[d.cable];
  };
  const mark = (at: string, i: number): string => {
    const m = place(at);
    if (!m) return '';
    return `<g class="pd-mark"><line x1="${m[0]}" y1="${m[1]}" x2="${m[2]}" y2="${m[3]}"/><circle cx="${m[2]}" cy="${m[3]}" r="4"/><circle cx="${m[0]}" cy="${m[1]}" r="15"/><text x="${m[0]}" y="${m[1] + 5.5}">${i + 1}</text></g>`;
  };
  const near = opts.zoom ? place(opts.zoom) : undefined;
  const ring = near ? `<circle class="pd-ring" cx="${near[2]}" cy="${near[3]}" r="30"/>` : '';
  const svg = picture(
    near ? [near[2] - p.zoom[0] / 2, near[3] - p.zoom[1] / 2, ...p.zoom].join(' ') : p.box,
    [p.scene, p.mount[d.mount], p.cage, p.body[d.body], d.switch ? p.switch : '', p.cable[d.cable], d.barrel ? p.barrel[d.cable] : '', ring, ...(opts.marks ?? []).map(mark)].join(''),
    opts.label);
  // the small picture has the left corner
  if (opts.inset) svg.setAttribute('preserveAspectRatio', 'xMaxYMid meet');
  return h(`figure.partpic${opts.which ? '.which' : ''}`, svg, opts.inset ?? null, opts.caption ? h('figcaption', opts.caption) : null);
}

/** A small bike with the part's place ringed; `read`: the other kind of part whose word was typed, marked too. */
function onBike(slot: string, label: string, read?: string): HTMLElement {
  const at = BIKE_PLACES.places[slot];
  const other = read ? BIKE_PLACES.places[read] : undefined;
  return h('div.onbike', { 'data-test': 'where-on-bike' }, picture(BIKE_PLACES.box, [
    BIKE_PLACES.bike,
    other ? `<circle class="pb-read" cx="${other[0]}" cy="${other[1]}" r="7"/>` : '',
    at ? `<circle class="pb-need" cx="${at[0]}" cy="${at[1]}" r="9"/>` : '',
  ].join(''), label));
}

/** The picture of the finder: the part in colour and where it is on the bike. */
const whichPart = (app: App, slot: string) => drawing(slot, { body: 'plain', cable: 'rear', mount: 'hanger' },
  { which: true, label: `The ${app.c.sourceNames().slot(slot)}, in colour`, inset: onBike(slot, texts(app).place) });

// ---------------------------------------------------------------- find

/**
 * What is typed and not sent yet: a redraw (a sheet opened, the phone turned) must not lose it. `base`: the evidence it
 * started from. The screens after the finder drop it, or "Look again" would show the old text.
 */
let draft: { journey: Journey; base: string; ev: Evidence } | null = null;
let liveTimer = 0;

/** The heading of a new screen takes the focus, so a screen reader starts there. */
function focusHead(): void {
  setTimeout(() => {
    if (!document.querySelector('.modal')) document.querySelector<HTMLElement>('.partscreen [data-head]')?.focus({ preventScroll: true });
  });
}
/** The assistant stands in the top bar of these screens: floating, it would lie on the picture. */
function bar(app: App, title: string, small: string): HTMLElement {
  const el = top(app, title, small);
  el.append(h('button.ib.barai', { 'aria-label': 'Ask the assistant (AI)', 'data-test': 'part-assistant', onclick: () => app.openOverlay({ k: 'assistant' }) }, icon(ICON.ai)));
  return el;
}

/** Gives a screen room below for what the phone's keyboard hides, as the page itself does not shrink. */
function roomForKeyboard(screen: HTMLElement): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const fit = () => {
    if (!screen.isConnected) return vv.removeEventListener('resize', fit);
    screen.style.setProperty('--keyboard', `${Math.max(0, Math.round(window.innerHeight - vv.height))}px`);
  };
  vv.addEventListener('resize', fit);
}
const head = (tag: 'h1' | 'h2', text: string) => h(`${tag}.h2q`, { tabindex: '-1', 'data-head': true }, text);

export function renderFindPart(app: App, j: Journey, s: Find): HTMLElement {
  const job = jobOf(app)!;
  const t = texts(app);
  const base = JSON.stringify(s.ev);
  if (draft?.journey !== j || draft.base !== base) draft = { journey: j, base, ev: s.ev };
  const now = draft;
  const data = app.c.partData(s.slot);
  const send = (ev: Evidence) => app.act((x) => x.setPart(ev), 'next');
  const label = app.c.sourceNames().slot(s.slot);

  const input = h('input', {
    type: 'text', value: now.ev.text ?? now.ev.word ?? '', placeholder: 'A word, a code or your bike', 'aria-label': `What is written on the ${label}`,
    autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', 'data-test': 'part-text',
  }) as HTMLInputElement;
  const clear = h('button.ib', { 'aria-label': 'Clear', 'data-test': 'part-clear', onclick: () => { type(''); input.focus(); } }, icon(ICON.close));
  const out = h('div.partanswer', { 'data-test': 'part-answer' });
  const stuck = h('button.btn.wide', { 'data-test': 'part-nothing', onclick: () => app.openOverlay({ k: 'part', sheet: 'photo' }) }, 'I can\'t read anything');
  const live = h('div.sr', { role: 'status', 'aria-live': 'polite' });
  const screen = screenWith(bar(app, `Your ${label}`, job.title), [h('div.partcols',
    h('div.first', whichPart(app, s.slot)),
    h('div.partside',
      head('h1', t.question),
      h('p.lead.first', t.where),
      h('div.partfield', input, clear),
      live,
      out))], [stuck]);
  screen.classList.add('partscreen');
  roomForKeyboard(screen);

  const fill = () => {
    const a = j.partAnswer(now.ev);
    clear.hidden = !input.value;
    screen.classList.toggle('typing', a.kind !== 'start');
    const told = a.kind === 'start' ? wall() : answer(app, s.slot, now.ev, a, send);
    // the picture stays, below the answer, unless the answer has its own
    if (a.kind !== 'start' && !told.some((x) => x.querySelector('svg, .onbike'))) told.push(whichPart(app, s.slot)!);
    out.replaceChildren(...told);
    // an answer has its own way on; this one is for who has read nothing we know
    stuck.parentElement!.hidden = !['start', 'typing', 'near', 'unknown'].includes(a.kind);
    return a;
  };
  const wall = () => [
    h('div.chips.partwall', { 'data-test': 'part-wall' }, app.c.bundle.wall.map((w: string) => h('button.cb', { 'data-test': `word-${w}`, onclick: () => send({ word: w }) }, w))),
    h('span.eyebrow', 'Only the maker\'s name?'),
    h('div.chips', [...new Set(data.parts.map((p) => p.brand!))].map((b) => h('button.cb', { 'data-test': `brand-${b}`, onclick: () => send({ word: b }) }, b.toUpperCase()))),
    h('button.link', { 'data-test': 'part-none', onclick: () => app.act((x) => x.noSuchPart(), 'next') }, t.none),
  ];
  const type = (text: string) => {
    input.value = text;
    // typing replaces what was tapped, except what the user counted or saw
    const { count, shifting } = now.ev;
    now.ev = text.trim() ? { text, ...(count ? { count } : {}), ...(shifting ? { shifting } : {}) } : {};
    fill();
    clearTimeout(liveTimer);
    liveTimer = window.setTimeout(() => (live.textContent = out.querySelector('h2')?.textContent ?? ''), 500);
  };
  input.addEventListener('input', () => type(input.value));
  input.addEventListener('keydown', (e) => e.key === 'Enter' && input.blur());
  fill();
  focusHead();
  return screen;
}

/** The finder's answer as one card: a sentence and at most one question, whose answers are more evidence. */
function answer(app: App, slot: string, ev: Evidence, a: Answer, send: (ev: Evidence) => void): HTMLElement[] {
  const t = texts(app);
  const parts = partsOf(app, slot, a.parts);
  const card = (title: string, ...body: Array<HTMLElement | HTMLElement[] | null>) => h('section.card', { 'data-test': `answer-${a.kind}` }, h('h2.h2', title), ...body);
  /** the commonest first (the wall's order); of a long list only the start, as a screen full of words is not read */
  const chips = (list: string[], tap: (x: string) => Evidence, num = false) => {
    const wall: string[] = app.c.bundle.wall;
    const rank = (x: string) => (wall.includes(x) ? wall.indexOf(x) : wall.length);
    const all = [...list].sort((x, y) => rank(x) - rank(y))
      .map((x) => h(`button.cb${num ? '.num' : ''}`, { 'data-test': `pick-${x}`, onclick: () => send(tap(x)) }, x));
    if (all.length <= FEW + 2) return h('div.chips', all);
    const box = h('div.chips', all.slice(0, FEW), h('button.cb.more', { 'data-test': 'pick-more', onclick: () => {
      box.replaceChildren(...all);
      all[FEW]!.focus();
    } }, 'More'));
    return box;
  };
  const next = (label: string, to: Evidence, test = 'part-next') => h('button.btn.next', { 'data-test': test, onclick: () => send(to) }, label);
  /** not every clue is a dead end: an evidence without its count, or from the start */
  const { count: _, ...uncounted } = ev;
  const bare = (x: string) => x.toLowerCase().replace(/[^a-z0-9]/g, '');
  const names = a.read.filter((x) => !/\d/.test(x));
  const heard = bare([ev.text, ev.word].filter(Boolean).join(''));
  // said only when it is not what was typed: a slip was corrected, or a word did not count
  const read = h('p.s', [
    ev.text && names.some((x) => !heard.includes(bare(x))) ? `We took that as ${names.join(' ')}.` : '',
    a.skipped.length && a.kind !== 'unknown' ? `We don't know “${a.skipped.join(' ')}”, so we left it out.` : '',
  ].filter(Boolean).join(' '));
  const stuck = (label: string) => h('button.link', { 'data-test': 'part-stuck', onclick: () => app.openOverlay({ k: 'part', sheet: 'photo' }) }, label);

  let body: HTMLElement;
  switch (a.kind) {
    case 'fits':
      body = card(nameOf(parts), h('p', 'This guide is made for it.'), next('Compare it with mine', ev));
      break;
    case 'ask':
      if (a.what === 'shifting') {
        const pick = (shifting: 'mechanical' | 'electronic', cable: string, says: string) => h('button', { 'data-test': `pick-${shifting}`, onclick: () => send({ ...ev, shifting }) },
          drawing(slot, { body: 'plain', cable, mount: 'hanger' }, { zoom: 'cable', label: '' }), says);
        body = card(t.shifting, h('div.partpair', pick('mechanical', 'front', t.cable), pick('electronic', 'none', t.battery)));
      } else if (a.what === 'count') {
        const all = ['5', '6', '7', '8', '9', '10', '11', '12', '13'];
        const pick = h('div', chips(a.options, (n) => ({ ...ev, count: Number(n) }), true));
        body = card(t.count,
          h('div.sprocketpic', { 'data-test': 'count-picture' }, picture(SPROCKETS_BEHIND.box, SPROCKETS_BEHIND.lines, t.count_picture)),
          h('ul.musts', { 'data-test': 'count-how' }, t.count_how.map((x: string, i: number) => h('li', h('i', String(i + 1)), h('span', x)))),
          pick,
          h('button.link', { 'data-test': 'pick-other', onclick: () => pick.replaceChildren(chips(all, (n) => ({ ...ev, count: Number(n) }), true)) }, 'Another number'));
      } else if (a.what === 'compare') {
        body = compare(app, slot, ev, a.options, card, send);
      } else if (a.what === 'word') {
        const brand = new Set(parts.map((p) => p.brand)).size === 1 ? parts[0]?.brand : undefined;
        body = card(brand ? `Which word is next to ${brand.toUpperCase()}?` : 'Which word is on it?', chips(a.options, (word) => ({ ...ev, word })),
          stuck('None of these'));
      } else {
        body = card('Which code is on the back?', h('p', 'The same name was printed on different parts. The code tells them apart.'),
          chips(a.options, (code) => ({ ...ev, part: parts.find((p) => p.codes?.[0] === code)!.id })),
          stuck('I can\'t find it'));
      }
      break;
    case 'typing':
      body = card('Go on typing', h('p', 'Or tap yours:'), chips(a.codes.slice(0, 6), (code) => ({ ...ev, text: code })));
      break;
    case 'near':
      body = card(`We don't know ${ev.text?.trim().toUpperCase()}`, h('p', 'Is it one of these?'), chips(a.codes.slice(0, 6), (code) => ({ ...ev, text: code })));
      break;
    case 'bike': {
      const m = app.c.bundle.models.find((x: any) => x.id === a.models[0]);
      const sold = app.c.partData(slot).all.find((p) => p.id === m?.components?.[slot]);
      body = sold
        ? card(`It was sold with a ${sold.name}`, h('p', 'Parts get swapped, so look at yours.'), next('Compare it with mine', { model: m.id }))
        : card('We know this bike, but not this part of it', h('p', 'What is written on the part itself?'));
      break;
    }
    case 'clash':
      body = card(`We know no ${a.read[0] ?? 'part'} with that many sprockets`, h('p', `We know it with ${a.counts.join(', ')}.`),
        h('div.row2', h('button.btn', { 'data-test': 'part-recount', onclick: () => send(ev.count ? uncounted : {}) }, 'Count again'), h('button.btn', { 'data-test': 'part-reread', onclick: () => send({}) }, 'Read again')));
      break;
    case 'wrong':
      body = card(a.is,
        onBike(slot, t.place, app.c.partData(slot).kinds.find((k) => k.title === a.is)?.id),
        h('p', a.tryWord ? `We need the ${app.c.sourceNames().slot(slot)}. Does it say ${a.tryWord.toUpperCase()} there too?` : `We need the ${app.c.sourceNames().slot(slot)}.`),
        h('div.row2', a.tryWord ? h('button.btn', { 'data-test': 'part-no', onclick: () => send({}) }, 'No') : null,
          a.tryWord ? h('button.btn.primary', { 'data-test': 'part-yes', onclick: () => send({ word: a.tryWord! }) }, 'Yes') : h('button.btn', { 'data-test': 'part-no', onclick: () => send({}) }, 'Read again')));
      break;
    case 'not-covered':
      body = card(parts.length ? `${nameOf(parts)}: not covered yet` : 'Not covered yet', h('p', a.why || NOT_COMPARED), next('What now?', ev));
      break;
    default:
      body = card(`We don't know “${a.skipped.join(' ') || ev.text || ev.word || ''}”`, h('p', 'Try the biggest word on the part, or the name on the frame.'),
        h('button.link', { 'data-test': 'part-next', onclick: () => send(ev) }, 'There is no other word'));
  }
  return [body, ...(read.textContent ? [read] : [])];
}

/** How many words or codes to tap are shown at once. */
const FEW = 12;
const NOT_COMPARED = 'Nobody has compared our steps with its manual yet.';

/** Two families that look alike: what tells them apart, as two drawings to tap. Ordered by id, so the order says nothing. */
function compare(app: App, slot: string, ev: Evidence, ids: string[], card: (title: string, ...body: HTMLElement[]) => HTMLElement, send: (ev: Evidence) => void): HTMLElement {
  const fams = ids.map((id) => app.c.family(id)!);
  const own = fams.find((f) => f.confused_with?.some((c) => ids.includes(c.family)))!;
  const c = own.confused_with!.find((x) => ids.includes(x.family))!;
  return card(c.ask,
    h('div.partpair', fams.map((f) => {
      const says = f === own ? c.mine : c.other;
      return h('button', { 'data-test': `look-${f.id}`, onclick: () => send({ ...ev, look: f.id }) }, drawing(slot, f.drawing, { zoom: c.at, label: '' }), says);
    })),
    h('button.link', { 'data-test': 'part-stuck', onclick: () => send({ ...ev, nothing: true }) }, 'I can\'t tell'));
}

// ---------------------------------------------------------------- look

/** The "Remember it" switch of the comparison on screen: on until tapped. */
let remember: { journey: Journey; ev: string; on: boolean } | null = null;

export function renderPartLook(app: App, j: Journey, s: Look): HTMLElement {
  draft = null;
  const t = texts(app);
  const key = JSON.stringify(s.ev);
  if (remember?.journey !== j || remember.ev !== key) remember = { journey: j, ev: key, on: true };
  const keep = remember;
  const look = s.family.look ?? [];
  const typed = s.ev.text ?? s.ev.word;
  const box = h('button.remember', { role: 'switch', 'aria-checked': String(keep.on), 'data-test': 'part-remember', onclick: () => {
    keep.on = !keep.on;
    box.setAttribute('aria-checked', String(keep.on));
  } }, h('span', `Remember it for ${s.bike ?? 'this bike'}`), h('i'));
  const screen = screenWith(bar(app, s.names.length === 1 ? s.names[0]! : nameOf(partsOf(app, s.slot, j.partAnswer(s.ev).parts)), 'Before you touch a screw'), [h('div.partcols',
    drawing(s.slot, s.family.drawing, { marks: look.map((l) => l.at), caption: 'Drawing. Compare only the numbered points.', label: look.map((l, i) => `${i + 1}: ${l.text}`).join('. ') }),
    h('div.partside', head('h1', s.saved ? 'Still this one on your bike?' : 'Yours must look like this'),
    s.saved ? h('p.lead', { 'data-test': 'part-saved' }, s.saved) : null,
    h('ul.musts', { 'data-test': 'part-musts' }, look.map((l, i) => h('li', h('i', String(i + 1)), h('span', l.text))),
      // what was counted is not in the drawing, so it has no number
      s.ev.count ? h('li', h('i', { 'aria-hidden': 'true' }, '+'), h('span', fillN(t.counted, s.ev.count))) : null),
    h('p.s', [
      typed && !s.saved ? `You read “${typed}”.` : '',
      s.names.length > 1 ? `It could be ${s.names.length <= 4 ? s.names.join(', ') : `one of ${s.names.length} parts`}. All take the same steps.` : '',
      s.sure ? '' : 'Less certain: you could not read the name.',
    ].filter(Boolean).join(' ')),
    s.lines.length ? h('div', h('span.eyebrow', 'We also know'), h('ul.list.madefor', s.lines.map((l) => h('li', h('div.li', { 'data-test': `made-${l.key}` },
      h('span.tx', h('b', `${l.label}: ${l.answer}`), h('span', l.from)),
      l.ask ? h('button.link', { 'data-test': `reask-${l.key}`, onclick: () => app.act((x) => x.reaskFact(l.key), 'next') }, 'Not right?') : null))))) : null,
    s.remember ? box : null,
    h('button.link', { 'data-test': 'part-checked', onclick: () => app.openOverlay({ k: 'part', sheet: 'checked' }) }, 'How was this checked?')),
  )], [
    h('button.btn.next', { 'data-test': 'part-accept', onclick: () => {
      app.act((x) => x.acceptPart(keep.on), 'next');
      if (s.remember && keep.on && !app.replay) app.toast(`Saved to ${s.bike}`);
    } }, 'Mine looks like this'),
    s.saved
      ? h('button.btn.wide', { 'data-test': 'part-changed', onclick: () => app.act((x) => x.setPart({}), 'next') }, 'No, it was changed')
      : h('button.btn.wide', { 'data-test': 'part-reject', onclick: () => app.act((x) => x.rejectPart(), 'next') }, 'Mine looks different'),
  ]);
  screen.classList.add('partscreen');
  focusHead();
  return screen;
}

// ---------------------------------------------------------------- stop

export function renderPartStop(app: App, _j: Journey, s: Stop): HTMLElement {
  draft = null;
  const title = s.why === 'other' ? 'This guide does not fit this bike'
    : s.why === 'unknown' ? 'We cannot tell which part you have'
      : s.names.length ? `${nameOf(app.c.partData(s.slot).parts.filter((p) => s.names.includes(p.name)))} is not covered yet` : 'Not covered yet';
  const why = s.why === 'unknown' ? 'So we show no steps that might be wrong.' : s.message || (s.why === 'other' ? 'This guide does not cover this bike yet.' : NOT_COMPARED);
  const screen = screenWith(top(app, app.bikeName, 'End of this guide'), [
    head('h1', title),
    h('p', { 'data-test': 'why' }, why),
    h('p.lead', 'We do not show a guess. A shop can help, or someone who knows the part.'),
    app.canChangeBike && s.why === 'other' ? h('button.link', { 'data-test': 'change-bike', onclick: () => app.changeBike() }, 'Choose another bike') : null,
    h('button.link', { 'data-test': 'part-again', onclick: () => app.act((x) => x.setPart({}), 'next') }, 'Look again'),
  ], [
    h('button.btn.primary.wide', { 'data-test': 'find-shop', onclick: () => app.act((x) => x.exitFindShop()) }, 'Find a shop'),
    s.why === 'other' ? null : h('button.btn.wide', { 'data-test': 'part-ask', onclick: () => app.openOverlay({ k: 'part', sheet: 'ask' }) }, 'Ask someone who knows'),
    h('button.btn.wide', { 'data-test': 'ask', onclick: () => app.openOverlay({ k: 'assistant' }) }, 'Ask the assistant'),
  ]);
  screen.classList.add('partscreen');
  focusHead();
  return screen;
}

// ---------------------------------------------------------------- sheets

export function partSheet(app: App, sheet: PartSheet, close: () => void): HTMLElement {
  const frame = (title: string, ...body: Array<HTMLElement | HTMLElement[] | null>) => h('div.card.sheet.partsheet', { role: 'dialog', 'aria-label': title, 'data-test': `part-sheet-${sheet}` },
    h('div.top', h('b.t', title), h('button.ib', { 'aria-label': 'Close', 'data-test': 'part-sheet-close', onclick: close }, icon(ICON.close))), ...body);
  const s = app.journey?.screen();
  if (sheet === 'list') return frame(...listSheet(app));
  if (sheet === 'checked' && s?.kind === 'part-look') return frame('How was this checked?', ...checkedLines(app, s.family.id, app.c.partData(s.slot).parts.filter((p) => s.names.includes(p.name))));
  if (sheet === 'photo' && s?.kind === 'find-part') {
    const ev = draft?.ev ?? s.ev;
    return frame('Let the phone look',
      h('ul.musts', texts(app).photo.map((x: string, i: number) => h('li', h('i', String(i + 1)), h('span', x)))),
      h('button.btn.next', { 'data-test': 'photo-found', onclick: close }, 'I found something'),
      h('button.btn.wide', { 'data-test': 'photo-nothing', onclick: () => { app.overlay = null; app.act((x) => x.setPart({ ...ev, nothing: true }), 'next'); } }, 'Still nothing'));
  }
  if (sheet === 'ask' && s?.kind === 'part-stop') return frame('Ask someone who knows', ...askBody(app, s));
  return frame('Nothing to show');
}

/** What a family's verdict rests on: whether and when it was compared, and the manuals of these parts. */
function checkedLines(app: App, family: string, parts: ComponentEntry[]): HTMLElement[] {
  const entry = app.c.coverage(jobOf(app)?.id ?? '').find((x) => x.family === family);
  const manuals = app.c.bundle.manuals.filter((m: any) => parts.some((p) => p.manual === m.id));
  return [
    h('p', entry?.checked ? `Every step was compared with the maker's manual on ${entry.checked}. No mechanic has tested it.` : 'Not checked yet: nobody has compared these steps with the maker\'s manual.'),
    ...manuals.map((m: any) => h('div', h('a', { href: m.url, target: '_blank', rel: 'noopener' }, m.title), h('p.s', `${m.version}, read on ${m.opened}`))),
  ];
}

function askBody(app: App, s: Stop): HTMLElement[] {
  const t = texts(app);
  const typed = s.ev.text ?? s.ev.word;
  const message = h('textarea.text', { 'aria-label': 'The message', 'data-test': 'ask-message', value: [
    t.ask, typed ? `I can read: ${typed}.` : 'I can read nothing on it.', s.ev.count ? fillN(t.ask_count, s.ev.count) : '', 'I\'ll add a photo.',
  ].filter(Boolean).join(' ') }) as HTMLTextAreaElement;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.value);
      app.toast('Copied. Add a photo of the part.');
    } catch {
      message.select();
      app.toast('Select the text and copy it.');
    }
  };
  return [
    h('p', 'Send this with a photo of the part, for example to a friend, a shop or a forum.'),
    message,
    h('div.row2',
      h('button.btn.primary', { 'data-test': 'ask-copy', onclick: copy }, 'Copy'),
      typeof navigator.share === 'function' ? h('button.btn', { 'data-test': 'ask-share', onclick: () => void navigator.share({ text: message.value }).catch(() => undefined) }, 'Share') : null),
  ];
}

/** Every part the guide covers, by family, then the ones it knows and does not cover. */
function listSheet(app: App): [string, ...HTMLElement[]] {
  const job = jobOf(app);
  if (!job) return ['Nothing to show'];
  const covered = app.c.coveredFamilies(job.id);
  const parts = app.c.coveredParts(job.id);
  const all = app.c.partData(job.slot).parts;
  const open = app.journey!.screen().kind;
  const mine = (p: ComponentEntry) => () => {
    app.overlay = null;
    app.act((x) => {
      if (x.screen().kind === 'intro') x.startFlow();
      x.setPart({ part: p.id });
    }, 'next');
  };
  const canPick = ['intro', 'find-part', 'part-look', 'part-stop'].includes(open);
  const out = h('div', { 'data-test': 'list-parts' });
  const row = (p: ComponentEntry, family?: string) => h('details', { 'data-test': `list-${p.id}` }, h('summary', p.name),
    h('div', h('span', `Codes: ${p.codes!.join(', ')}`), p.sprockets ? h('span', `${p.sprockets.join(', ')} sprockets`) : null, family ? checkedLines(app, family, [p]) : null,
      family && canPick ? h('button.btn', { 'data-test': `mine-${p.id}`, onclick: mine(p) }, 'This is mine') : null));
  const fill = (q: string) => {
    const wanted = q.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (p: ComponentEntry) => wanted.every((w) => [p.name, ...(p.words ?? []), ...p.codes!, ...(p.sprockets ?? [])].join(' ').toLowerCase().includes(w));
    const groups = covered.map((f) => ({ f, list: parts.filter((p) => p.family === f.id && hit(p)) })).filter((g) => g.list.length);
    const others = all.filter((p) => !parts.includes(p) && hit(p));
    out.replaceChildren(
      ...groups.flatMap(({ f, list }) => [h('h3', f.name), drawing(job.slot, f.drawing, { label: f.name })!, ...list.map((p) => row(p, f.id))]),
      ...(others.length ? [h('h3', 'Known, not covered'), ...others.map((p) => row(p))] : []),
      ...(groups.length || others.length ? [] : [h('p', 'No part with that.')]),
    );
  };
  const filter = h('input.text', { type: 'text', placeholder: 'Filter by name, code or number', 'aria-label': 'Filter the parts', autocomplete: 'off', 'data-test': 'list-filter' }) as HTMLInputElement;
  filter.addEventListener('input', () => fill(filter.value));
  fill('');
  return ['Parts it is made for',
    h('p', 'Checked means: compared with the maker\'s manual, not tested by a mechanic.'),
    filter, out];
}
