// Every screen of a journey: questions, run choices, tools, cards, exits, job, shop summary, done.
// One card component serves inspections, steps and checks.

import { UNKNOWN } from '../../../core/conditions.js';
import type { Card, Journey, Peek, Screen, ShopSummary } from '../../../core/journey.js';
import { roughMinutes, visitKey } from '../../../core/journey.js';
import type { StageView } from '../stage/types.js';
import type { App } from './app.js';
import { bikeTitle } from '../engine/bikes.js';
import { copyLinkButton } from './dev.js';
import { TOOL_ICONS } from '../../../catalog/icons.js';
import { countBox, turnBox } from './turn.js';
import { renderFindPart, renderPartLook, renderPartStop } from './part.js';
import { h, icon, ICON, KIND } from '../dom.js';

const EXIT_TITLE: Record<string, string> = {
  unsafe: 'Do not ride',
  not_covered: 'Not supported yet',
  not_needed: 'Not needed',
  shop_only: 'A shop has to do this',
};

const POSITION_LABEL: Record<string, string> = { front: 'Front', rear: 'Rear' };

export function top(app: App, title: string, small: string, opts: { close?: boolean } = {}): HTMLElement {
  return h('div.wh',
    h('button.ib', { 'aria-label': opts.close ? 'Close' : 'Back', 'data-test': opts.close ? 'close' : 'back', onclick: () => (opts.close ? app.closeJourney() : app.back()) }, icon(opts.close ? ICON.close : ICON.back)),
    h('div.t', h('small', small), h('b', title)),
    copyLinkButton(app),
  );
}

export function screenWith(head: HTMLElement, body: (HTMLElement | null)[], cta?: (HTMLElement | null)[]): HTMLElement {
  return h('section.screen', head, h('div.scroll', body), cta ? h('div.cta', cta) : null);
}

export function renderJourney(app: App, j: Journey): HTMLElement {
  const s = j.screen();
  switch (s.kind) {
    case 'intro':
      return renderIntro(app, s);
    case 'position':
      return screenWith(top(app, app.bikeName, 'Before you start'), [
        h('h1.h2q', 'Which one?'),
        h('div.qopts', s.values.map((v) => h('button.opt', { 'data-test': `pos-${v}`, onclick: () => app.act((x) => x.answerPosition(s.param, v), 'next') }, h('span.ol', POSITION_LABEL[v] ?? v)))),
      ]);
    case 'question':
      return renderQuestion(app, j, s);
    case 'tool-question':
      return screenWith(top(app, app.bikeName, 'Before you start'), [
        h('h1.h2q', `Do you have this? ${app.c.toolName(s.tool)}`),
        h('div.qopts',
          h('button.opt', { onclick: () => app.act((x) => x.answerTool(s.tool, true), 'next') }, h('span.ol', 'Yes')),
          h('button.opt', { onclick: () => app.act((x) => x.answerTool(s.tool, false), 'next') }, h('span.ol', 'No')),
        ),
      ]);
    case 'choice':
      return renderChoice(app, s);
    case 'tools':
      return renderTools(app, s);
    case 'card':
      return renderCard(app, j, s.card);
    case 'exit':
      return renderExit(app, s);
    case 'not-covered':
      if (s.wrongBike) {
        // The why comes from the job's not_covered text; the line below it is only for when none matches.
        const change = app.canChangeBike;
        return screenWith(top(app, app.bikeName, 'End of this guide'), [
          h('h1.h2q', 'This guide does not fit this bike'),
          h('p', { 'data-test': 'why' }, s.message || 'This guide does not cover this bike yet.'),
          h('p.lead', change
            ? 'Choose another bike, or get help: a shop can do it, or ask the assistant.'
            : 'We do not show a guess. A shop can help, or ask the assistant.'),
        ], [
          change ? h('button.btn.primary.wide', { 'data-test': 'change-bike', onclick: () => app.changeBike() }, 'Choose another bike') : null,
          h(change ? 'button.btn.wide' : 'button.btn.primary.wide', { 'data-test': 'find-shop', onclick: () => app.act((x) => x.exitFindShop()) }, 'Find a shop'),
          h('button.btn.wide', { 'data-test': 'ask', onclick: () => app.openOverlay({ k: 'assistant' }) }, 'Ask the assistant'),
        ]);
      }
      return screenWith(top(app, app.bikeName, 'End of this guide'), [
        h('h1.h2q', 'Not covered yet'),
        h('p', s.message),
        h('p.lead', 'We do not show a guess. A shop can help, or ask the assistant.'),
      ], [
        h('button.btn.primary.wide', { 'data-test': 'find-shop', onclick: () => app.act((x) => x.exitFindShop()) }, 'Find a shop'),
        h('button.btn.wide', { 'data-test': 'ask', onclick: () => app.openOverlay({ k: 'assistant' }) }, 'Ask the assistant'),
      ]);
    case 'job':
      return renderJob(app, s);
    case 'shop':
      return renderShop(app, s.summary);
    case 'done': {
      // Only a yes marks the job done: after a diagnosis "Did it fix it?" is that ask.
      const finish = (mark: boolean) => () => {
        if (mark) app.act((x) => x.markDone());
        app.closeJourney();
        if (mark) app.toast('Nice work. Happy riding.');
      };
      const ask = !s.askFixed && s.job && !s.marked;
      return echoIntro(screenWith(top(app, s.title, 'Done', { close: true }), [
        h('h1.h1', 'Done'),
        h('p.lead', 'Nothing is left apart.'),
        s.minutes ? h('div.stats', stat(roughMinutes(s.minutes, s.minutes), 'of work')) : null,
        s.askFixed ? h('h2.h2', 'Did it fix it?') : ask ? h('h2.h2', 'Mark this job as done?') : null,
      ], s.askFixed
        ? [
          h('button.btn.primary.wide', { 'data-test': 'fixed-yes', onclick: finish(true) }, 'Yes, it works'),
          h('button.btn.wide', { 'data-test': 'fixed-no', onclick: () => app.act((x) => x.notFixed(), 'next') }, 'No, still not right'),
        ]
        : ask
          ? [
            h('button.btn.primary.wide', { 'data-test': 'mark-done', onclick: finish(true) }, 'Yes, mark it done'),
            h('button.btn.wide', { 'data-test': 'not-yet', onclick: finish(false) }, 'Not yet'),
          ]
          : [h('button.btn.primary.wide', { 'data-test': 'done', onclick: () => {
            app.closeJourney();
            app.toast('Nice work. Happy riding.');
          } }, 'Back to the start')]), j.kind);
    }
    case 'todo': {
      // Ended early (R2EndEarly): "so far", what is not looked at yet, and the way to finish.
      const early = s.unchecked.length > 0;
      const so = early ? ' so far' : '';
      return echoIntro(screenWith(top(app, s.title, early ? 'So far' : 'Result', { close: true }), [
        h('h1.h1', s.items.length ? `${s.items.length} ${plural(s.items.length, 'thing')} to do${so}` : early ? 'Nothing to do so far' : 'All looks fine'),
        s.items.length ? h('p.lead', 'Each item opens what you can do about it.') : early ? null : h('p.lead', 'The check found nothing to do.'),
        s.looked ? h('div.stats', stat(String(s.looked), early ? `of ${s.looked + s.unchecked.length} looked at` : `${plural(s.looked, 'check')} looked at`), stat(String(s.items.length), 'to do')) : null,
        h('ul.list', s.items.map((f) => {
          const st = app.c.inspection(f.inspection)?.states.find((x: any) => x.id === f.state);
          return h('li', h('button.li', { 'data-test': `todo-${f.job}`, onclick: () => app.act((x) => x.openTodo(f), 'next') },
            h('span.tx', h('b', app.c.jobTitle(f.job!)), h('span', st?.label ?? '')),
            f.urgency === 'do_not_ride' ? h('span.badge.warn', 'Do not ride') : h('span.badge', 'Soon'),
          ));
        })),
        early
          ? h('div.card.unchecked', { 'data-test': 'unchecked' },
            h('span.eyebrow', 'Not looked at yet'),
            h('ul.bul', s.unchecked.map((t) => h('li', t))),
            h('button.btn', { 'data-test': 'finish-check', onclick: () => app.act((x) => x.finishCheck(), 'next') }, 'Finish the routine check'))
          : null,
      ], [h('button.btn.primary.wide', { 'data-test': 'done', onclick: () => app.closeJourney() }, early ? 'Done for now' : 'Done')]), 'routine');
    }
    case 'keep':
      return renderKeep(app, j, s);
    case 'made-for':
      return renderMadeFor(app, s);
    case 'find-part':
      return renderFindPart(app, j, s);
    case 'part-look':
      return renderPartLook(app, j, s);
    case 'part-stop':
      return renderPartStop(app, j, s);
    case 'parts-fix':
      return screenWith(top(app, app.bikeName, 'About your bike'), [
        h('h1.h2q', s.parts.length === 1 ? 'A part on your list may be wrong' : 'Parts on your list may be wrong'),
        h('p.lead', { 'data-test': 'parts-fix-text' }, s.text),
      ], [h('div.row2',
        h('button.btn', { 'data-test': 'parts-leave', onclick: () => app.act((x) => x.leaveParts(), 'next') }, 'Leave it'),
        h('button.btn.primary', { 'data-test': 'parts-mark', onclick: () => app.act((x) => x.markNotSure(), 'next') }, s.parts.length === 1 ? 'Yes, mark it' : 'Yes, mark them'),
      )]);
    case 'closed':
      return h('section.screen');
  }
}

// ---------------------------------------------------------------- intro

const INTRO: Record<Card['flowKind'], { head: string; lead: (title: string) => string; what: string }> = {
  routine: { head: 'Let\'s look over your bike', lead: () => 'Anything that needs work goes on its to-do list.', what: 'check' },
  diagnosis: { head: 'Let\'s find the cause', lead: (t) => t, what: 'check' },
  tutorial: { head: '', lead: () => 'Step by step, with 3D.', what: 'step' },
};

const plural = (n: number, w: string) => `${n === 1 ? w : `${w}s`}`;
const stat = (v: string, l: string) => h('div.stat', h('b', v), h('span', l));
const kindChip = (kind: Card['flowKind']) => h('span.kchip', icon(KIND[kind].icon), KIND[kind].name);

/** The start of a flow: kind, title, what it takes; its end screen echoes it (`echoIntro`). */
function renderIntro(app: App, s: Extract<Screen, { kind: 'intro' }>): HTMLElement {
  const k = INTRO[s.flowKind];
  return h('section.screen.intro', { 'data-test': `intro-${s.flowKind}` },
    h('div.wh',
      h('button.ib', { 'aria-label': 'Back', 'data-test': 'back', onclick: () => app.back() }, icon(ICON.back)),
      h('span.sp'),
      copyLinkButton(app),
    ),
    h('div.scroll',
      h('div.introicon', icon(KIND[s.flowKind].icon)),
      h('div.chips',
        s.from ? h('span.kchip.from', { 'data-kind': s.from }, icon(KIND[s.from].icon), `From your ${KIND[s.from].name.toLowerCase()}`) : null,
        kindChip(s.flowKind),
      ),
      h('h1.h1', s.flowKind === 'tutorial' ? s.title : k.head),
      h('p.lead', k.lead(s.title)),
      h('div.stats',
        s.minutes ? stat(s.minutes, 'time') : null,
        s.count ? stat(String(s.count), plural(s.count, k.what)) : null,
        s.rides ? stat(String(s.rides), plural(s.rides, 'test ride')) : null,
        s.difficulty ? stat(`${s.difficulty} of 3`, 'difficulty') : null,
      ),
      s.parts ? h('button.link', { 'data-test': 'intro-parts', onclick: () => app.openOverlay({ k: 'part', sheet: 'list' }) }, `Made for ${s.parts} ${plural(s.parts, app.c.sourceNames().slot(app.c.job(app.c.ix.tutorials.get(s.flow)?.job)?.part))}`) : null,
      h('p.s.bikeline', app.bikeName),
    ),
    h('div.cta', h('button.btn.next', { 'data-test': 'intro-start', onclick: () => app.act((x) => x.startFlow(), 'next') }, 'Start')),
  );
}

/** The end of a flow in the look of its intro: the kind's symbol and chip above the body. */
function echoIntro(screen: HTMLElement, kind: Card['flowKind'] | undefined): HTMLElement {
  screen.classList.add('intro');
  if (kind) screen.querySelector('.scroll')?.prepend(h('div.introicon', icon(KIND[kind].icon)), h('div.chips', kindChip(kind)));
  return screen;
}

// ---------------------------------------------------------------- keep what the flow learned

function renderKeep(app: App, j: Journey, s: Extract<Screen, { kind: 'keep' }>): HTMLElement {
  const c = app.c;
  const label = (k: string) => c.t(c.fact(k)?.label) || k;
  const lines = s.learned.length
    ? h('ul.bul', { 'data-test': 'keep-facts' }, s.learned.map(([k, v]) => h('li', `${label(k)}: ${c.valueText(k, v)}`)))
    : null;
  // Side by side, so the name field keeps its room on a phone held sideways.
  const skip = h('button.btn', { 'data-test': 'keep-skip', onclick: () => app.act((x) => x.keepSkip(), 'next') }, 'Not now');
  if (s.bike) {
    return screenWith(top(app, s.bike, 'Before you go on'), [
      h('h1.h2q', `Save this to ${s.bike}?`),
      h('p.lead', 'The app learned this about your bike. Saved, it will not ask again.'),
      lines,
    ], [h('div.row2', skip, h('button.btn.primary', { 'data-test': 'keep-save', onclick: () => {
      app.act((x) => x.keepSave(), 'next');
      if (!app.replay) app.toast(`Saved to ${s.bike}`);
    } }, 'Save'))]);
  }
  const title = bikeTitle(j.bikeFacts);
  const name = h('input.text', { value: title, maxlength: 32, placeholder: 'e.g. Blue city bike', 'aria-label': 'Name of the bike', 'data-test': 'keep-name' }) as HTMLInputElement;
  const save = h('button.btn.primary', { 'data-test': 'keep-save', disabled: !title, onclick: () => {
    const n = name.value.trim();
    if (!n) return;
    app.act((x) => x.keepSave(n), 'next');
    // act() has written the new bike to the garage (never while a flow is replayed)
    const b = app.flowBike;
    if (b && !app.replay) {
      app.adoptSession(b);
      app.toast(`Added "${b.name}" to your garage`);
    }
  } }, 'Add to my garage') as HTMLButtonElement;
  name.addEventListener('input', () => (save.disabled = !name.value.trim()));
  name.addEventListener('keydown', (e) => e.key === 'Enter' && save.click());
  return screenWith(top(app, app.bikeName, 'Before you go on'), [
    h('h1.h2q', 'Keep this bike in your garage?'),
    h('p.lead', s.learned.length ? 'The app learned this about it. In your garage, it will not ask again.' : 'Then the to-do items found stay with it.'),
    lines,
    s.findings ? h('p.s', `${s.findings === 1 ? 'One finding' : `${s.findings} findings`} from this check go with it.`) : null,
    h('div.field', h('label', 'Name of the bike'), name),
  ], [h('div.row2', skip, save)]);
}

// ---------------------------------------------------------------- made for your bike

/** What the tutorial is made from: each value, where it came from, and "Not right?" to ask it again. */
function renderMadeFor(app: App, s: Extract<Screen, { kind: 'made-for' }>): HTMLElement {
  return screenWith(top(app, app.bikeName, 'Before you start'), [
    h('h1.h2q', 'Made for your bike'),
    h('p.lead', `These steps are picked for ${s.bike || 'your bike'}, from what we know about it:`),
    h('ul.list.madefor', { 'data-test': 'made-for-lines' }, s.lines.map((l) => h('li',
      h('div.li', { 'data-test': `made-${l.key}` },
        h('span.tx', h('b', `${l.label}: ${l.answer}`), h('span', l.from)),
        l.ask ? h('button.link', { 'data-test': `reask-${l.key}`, onclick: () => app.act((x) => x.reaskFact(l.key), 'next') }, 'Not right?') : null,
      )))),
  ], [h('button.btn.next', { 'data-test': 'made-for-start', onclick: () => app.act((x) => x.acceptMadeFor(), 'next') }, 'Start')]);
}

// ---------------------------------------------------------------- questions and pre-steps

function renderQuestion(app: App, j: Journey, s: Extract<Screen, { kind: 'question' }>): HTMLElement {
  const c = app.c;
  const f = s.fact;
  const q = f?.question;
  const values = c.factValues(s.key);
  const answer = (v: any) => app.act((x) => x.answerFact(s.key, v), 'next');
  const pic = q?.picture;
  const helpText = f?.help ? c.t(f.help) : '';
  const box = h('div.helpbox', { hidden: true, 'data-test': 'help-text' },
    h('p', helpText),
    h('p.s', 'Still not sure? The assistant can help.'),
  );
  const hb = h('button.helpbtn', {
    'aria-label': 'Help with this question', 'aria-expanded': 'false', 'data-test': 'help',
    onclick: () => {
      box.hidden = !box.hidden;
      hb.setAttribute('aria-expanded', String(!box.hidden));
    },
  }, icon(ICON.help));
  const body: (HTMLElement | null)[] = [
    h('div.qhead', h('h1.h2q', q ? c.t(q) : s.key), helpText ? hb : null),
    // the bike's parts disagree on this fact: what each says, before the answers
    s.disagree ? h('div.note', { 'data-test': 'disagree' }, s.disagree) : null,
    helpText ? box : null,
  ];
  if (values.length) {
    body.push(h('div.qopts', values.map((v) =>
      h('button.opt', { 'data-test': `answer-${v}`, onclick: () => answer(v) },
        pic ? h('span.pic', { 'aria-hidden': 'true' }, 'Picture') : null,
        h('span.ol', c.valueText(s.key, v)),
      ),
    )));
  } else {
    const inp = h('input.text', { type: f?.type === 'number' ? 'number' : 'text', 'aria-label': 'Your answer' }) as HTMLInputElement;
    body.push(inp, h('button.btn.primary.wide', { onclick: () => inp.value.trim() && answer(f?.type === 'number' ? Number(inp.value) : inp.value.trim()) }, 'Continue'));
  }
  // allow_unknown: false (the barrel adjuster): only the answers; the help and the assistant are the way on.
  if (f?.allow_unknown !== false) body.push(h('button.link', { 'data-test': 'answer-unknown', onclick: () => answer(UNKNOWN) }, 'I\'ll check later'));
  const head = top(app, app.bikeName, 'About your bike');
  // A fact with 3D fields: the question hosts the 3D view, like a card. The view is one
  // element that moves from screen to screen.
  if (!s.stage || app.store.data.textOnly) return screenWith(head, body);
  app.stage.show({
    id: `fact:${s.key}`, bike: app.bikeName, focus: s.stage.focus, show: s.stage.show, view: s.stage.view, animation: s.stage.animation,
    facts: j.bikeFacts,
  });
  return h('section.screen', head,
    h('main.app.exitapp.qapp', { 'data-test': 'question-3d' }, app.stage.el, h('section.side', h('div.scroll', body))),
  );
}

function renderChoice(app: App, s: Extract<Screen, { kind: 'choice' }>): HTMLElement {
  const c = app.c;
  const ch = s.choice;
  return screenWith(top(app, app.bikeName, 'Before you start'), [
    h('h1.h2q', ch.question),
    h('div.qopts', ch.options.map((o: any) =>
      h('button.opt', { 'data-test': `choice-${o.id}`, onclick: () => app.act((x) => x.choose(ch.id, o.id), 'next') },
        h('span.ol',
          h('span', o.label, o.recommended ? h('span.badge.ready', { style: 'margin-left:8px;vertical-align:2px' }, 'Recommended') : null),
          o.note ? h('small', o.note) : null,
          o.requires_tools?.length ? h('small', `Needs: ${o.requires_tools.map((t: string) => c.toolName(t)).join(', ')}`) : null,
          o.warning ? h('span.warn', o.warning) : null,
        ),
      ),
    )),
  ]);
}

/** A tool's drawing from catalog/icons.ts: lines in the running-text colour, the accent in the flow's; null while none is drawn. */
function toolIcon(c: App['c'], id: string, px: number): SVGSVGElement | null {
  const d = TOOL_ICONS[c.tool(id)?.icon ?? ''];
  if (!d) return null;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 48 48');
  svg.setAttribute('width', String(px));
  svg.setAttribute('height', String(px));
  svg.setAttribute('stroke-width', String(d.width));
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('toolicon');
  svg.innerHTML = `${d.lines}<g class="acc">${d.accent}</g>`;
  return svg;
}

/**
 * The tools screen (design board R2Tools): what the guide needs sits in a plain group that cannot
 * be ticked, what is only helpful can be ticked. The i in the corner of every tile opens `toolSheet`.
 */
function renderTools(app: App, s: Extract<Screen, { kind: 'tools' }>): HTMLElement {
  const c = app.c;
  const info = (id: string) => h('button.toolinfo', { 'aria-label': `What is this? ${c.toolName(id)}`, 'data-test': `info-${id}`, onclick: () => app.openOverlay({ k: 'tool', id }) }, icon(ICON.info));
  const face = (id: string) => [toolIcon(c, id, 60), h('b', c.toolName(id))];
  const needTile = (id: string) => h('div.toolwrap', info(id), h('div.tooltile.need', { 'data-test': `need-${id}` }, face(id)));
  const helpTile = (id: string) => h('div.toolwrap', info(id),
    h('button.tooltile', { role: 'checkbox', 'aria-checked': String(s.ticked.includes(id)), 'data-test': `tool-${id}`, onclick: () => app.act((x) => x.toggleTool(id)) },
      h('span.box', icon(ICON.check)), face(id)),
  );
  // A set the bike's data has decided is one tool that is simply needed.
  const needed = [...s.required, ...s.oneOf.filter((u) => u.decided).flatMap((u) => u.options)];
  const open = s.oneOf.filter((u) => !u.decided);
  /** one tier: a heading with what it means, then the tiles */
  const tier = (cls: string, title: string, sub: string | null, tiles: HTMLElement) => h(`section.tier.${cls}`, { 'data-test': `tier-${cls}` }, h('b', title), sub ? h('p.s', sub) : null, tiles);
  // A ticked tool that answers a run choice (the work stand): the option is taken, its warning still applies.
  const by = s.holdBy.filter((x) => s.ticked.includes(x.tool));
  return screenWith(top(app, 'Tools and parts', 'Before you start'), [
    needed.length ? tier('needed', 'Needed', 'The guide cannot be done properly without these.', h('div.tiles', needed.map(needTile))) : null,
    ...open.map((u) => tier('oneof', 'You need one of these', c.ix.tool_sets.get(u.set)?.tell_apart ?? 'Use the one that fits your bike.',
      h('div.tiles.orrow', u.options.flatMap((id, i) => [i ? h('span.or', 'or') : null, needTile(id)])))),
    s.helpful.length ? tier('helpful', 'Helpful', 'Tap what you have. The guide then uses it.', h('div.tiles', s.helpful.map(helpTile))) : null,
    ...by.map((x) => h('div.note', { 'data-test': `hold-by-${x.tool}` }, h('span', 'How the bike is held: '), h('strong', x.label), h('span', '.'), x.warning ? h('span.warn', ` ${x.warning}`) : null)),
    s.parts.length ? h('section.tier', { 'data-test': 'parts' },
      h('b', 'Parts you need'),
      h('ul.list', s.parts.map((p) => h('li', h('div.li', h('span.tx', h('b', p.name ?? p.id), p.note ? h('span', p.note) : null))))),
    ) : null,
  ], [h('button.btn.next', { 'data-test': 'tools-ok', onclick: () => app.act((x) => x.startTutorial(), 'next') }, 'Next')]);
}

/**
 * What a tool is (its description) and what else works (its substitutes), from the i on a tile of the tools screen
 * (`App.overlay` `tool`). A helpful tool not ticked yet also offers "I have one".
 */
export function toolSheet(app: App, id: string, close: () => void): HTMLElement {
  const c = app.c;
  const t = c.tool(id);
  const s = app.journey?.screen();
  const canTick = s?.kind === 'tools' && s.helpful.includes(id) && !s.ticked.includes(id);
  const alt: string[] = (t?.substitutes ?? []).map((x: any) => x.name);
  return h('div.card.sheet.toolsheet', { role: 'dialog', 'aria-label': c.toolName(id), 'data-test': 'tool-info' },
    h('div.toolhead',
      h('span.toolbig', toolIcon(c, id, 76)),
      h('div', h('b.t', c.toolName(id)), t?.description ? h('p', t.description) : null),
    ),
    alt.length ? h('div.section', h('span.eyebrow', 'Also works'), ...alt.map((a) => h('p', a))) : null,
    h('div.row2',
      h('button.btn', { 'data-test': 'tool-info-close', onclick: close }, 'Close'),
      canTick ? h('button.btn.primary', { 'data-test': 'tool-have', onclick: () => { app.overlay = null; app.act((x) => x.toggleTool(id)); } }, 'I have one') : null,
    ),
  );
}

// ---------------------------------------------------------------- card column

/**
 * The card column. The text box (one element for the whole app, `COL.guide`) scrolls through slots: the cards
 * before the current one above it, the current card, and the cards after it below, each at least as tall as the box
 * and dimmed while it is not in view. A tutorial's column holds its whole path as far as it is known without a tap,
 * so quick swipes in a row never reach its end; a diagnosis and the routine check hold one
 * card each way (they move on by an answer). The browser's own scrolling, with snap points, moves between them:
 * touch, touchpad, mouse wheel and keys alike, one card per gesture (`scroll-snap-stop`). When the scroll comes to
 * rest on a card k slots away, the journey moves k times (`next`, `backCard`) and the column is filled again around
 * the new card at the same place on screen, so nothing jumps. A move made another way (the pager, a key, Back, an
 * answer that goes on) fills the column with the view where it was and then scrolls to the new card.
 *
 * Nothing writes the scroll position or replaces the slots while a finger is down (iOS scrolls outside the page
 * then and loses such writes): a fill asked for then waits until the finger lifts and the scroll rests.
 *
 * The slots come from `Journey.peekNext` and `peekBack`, so they are the very screens the moves lead to. A card
 * that still waits for an answer shows the top of the next card, which the box does not stop on ('locked'):
 * scrolling there springs back. Where the answers lead to different cards (a diagnosis), nothing is shown below
 * until the answer is given.
 *
 * The box stays in the page from card to card (`patchCard`): a touchpad gesture belongs to the
 * element it started on, and Chrome drops the rest of a gesture whose element was removed.
 */
const COL = {
  guide: null as HTMLElement | null,
  /** where the view is: the slot at the top of the box, and how far into it */
  anchor: null as { key: string; offset: number } | null,
  /** moves the journey k cards on (k > 0) or back (k < 0) */
  go: null as ((k: number) => void) | null,
  /** a finger is on the column */
  touching: false,
  /** a fill asked for while a finger was down: done at the next rest */
  pending: null as (() => void) | null,
  timer: 0,
  /**
   * The column is scrolling to the new card by itself (after the pager, a key, Back or an answer that goes on).
   * Until it gets there, a rest means nothing: the jump that starts it ends with a scrollend while
   * the view still shows the card it came from, which would read as scrolling back to it.
   */
  moving: null as { to: number; until: number } | null,
  /**
   * The 3D view of each card in the column, by its distance from the current card (`data-d`: -1 the card before,
   * 1 the card after); none in text-only mode or for a screen that is no card.
   */
  views: new Map<number, StageView>(),
  /** which of them the 3D view shows */
  shown: 0,
  stage: null as { show(v: StageView): void; playSolution(anims: any[]): void } | null,
  /** the current card's looping solution (a tutorial's picked fix), and which card and answer it is for */
  solution: null as any[] | null,
  solKey: '',
};

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const HAS_SCROLLEND = typeof window !== 'undefined' && 'onscrollend' in window;

function guideEl(): HTMLElement {
  if (COL.guide) return COL.guide;
  const g = h('div.guide');
  let raf = 0;
  let lastScroll = 0;
  // Rest is the scrollend event, or (older Safari, or a touch the browser did not snap) a moment without scrolling.
  const restSoon = (ms: number) => {
    clearTimeout(COL.timer);
    COL.timer = window.setTimeout(() => {
      if (COL.touching) return;
      if (performance.now() - lastScroll < ms - 20) restSoon(ms);
      else settle(g);
    }, ms);
  };
  g.addEventListener('scroll', () => {
    lastScroll = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => noteView(g));
    if (!HAS_SCROLLEND) restSoon(180);
  }, { passive: true });
  g.addEventListener('scrollend', () => settle(g));
  const lift = (e: Event) => {
    COL.touching = (e as TouchEvent).touches.length > 0;
    if (!COL.touching) restSoon(350);
  };
  // A touch's end goes to the element it started on, also when a new screen has taken that out of the page since,
  // so the end is heard there.
  g.addEventListener('touchstart', (e) => {
    COL.touching = true;
    for (const ev of ['touchend', 'touchcancel']) e.target?.addEventListener(ev, lift, { once: true, passive: true });
  }, { passive: true });
  // The user's own gesture takes over from the column's scroll, and stops the teaching nudge.
  for (const ev of ['wheel', 'pointerdown', 'keydown']) {
    g.addEventListener(ev, () => {
      COL.moving = null;
      g.classList.remove('nudging');
    }, { passive: true });
  }
  COL.guide = g;
  return g;
}

const slotsOf = (g: HTMLElement) => [...g.children] as HTMLElement[];

/**
 * Remembers which slot the view is in, lights the slot in the middle of the box, and lets the 3D
 * view show the card the scroll is heading for (not while the column scrolls by itself).
 */
function noteView(g: HTMLElement): void {
  if (!g.isConnected) return;
  const top = g.scrollTop;
  const mid = top + g.clientHeight / 2;
  for (const s of slotsOf(g)) {
    if (top >= s.offsetTop - 1 && top < s.offsetTop + s.offsetHeight) COL.anchor = { key: s.dataset.key!, offset: Math.max(0, top - s.offsetTop) };
    s.classList.toggle('lit', mid >= s.offsetTop && mid < s.offsetTop + s.offsetHeight);
  }
  if (!COL.moving) showAhead(g);
}

/**
 * Where the scroll would come to rest if let go now: the slot whose resting places are nearest (the browser's
 * snapping decides the same way), on a tie the one nearer the current card. A locked card is never a resting
 * place. `d`: its distance from the current card (`data-d`); `rest`: the scroll position it would rest at (a card
 * taller than the box rests anywhere from its top to its last resting place).
 */
function ahead(g: HTMLElement): { d: number; rest: number } | null {
  const top = g.scrollTop;
  const room = g.clientHeight;
  let best: { d: number; rest: number; far: number } | null = null;
  for (const s of slotsOf(g)) {
    if (s.classList.contains('locked')) continue;
    const d = Number(s.dataset.d);
    const rest = Math.min(Math.max(top, s.offsetTop), s.offsetTop + Math.max(0, s.offsetHeight - room));
    const far = Math.abs(rest - top);
    if (!best || far < best.far || (far === best.far && Math.abs(d) < Math.abs(best.d))) best = { d, rest, far };
  }
  return best;
}

/**
 * The 3D view follows the scroll: as soon as letting go would land on another card, it shows that
 * card (camera, focus, animation), before the scroll has come to rest; back on the current card, it
 * shows that one again. The move itself waits for the rest; it then shows the same view, so nothing
 * restarts. A slot that is not a card leaves the view as it is.
 */
function showAhead(g: HTMLElement): void {
  const a = ahead(g);
  if (!a || a.d === COL.shown || !COL.stage) return;
  const v = COL.views.get(a.d);
  if (!v) return;
  COL.shown = a.d;
  COL.stage.show(v);
  if (a.d === 0 && COL.solution) COL.stage.playSolution(COL.solution);
}

/**
 * The scroll came to rest, with no finger down. A fill that waited for this comes first. On another card (the
 * browser's snapping normally leaves it right on one): the journey moves there. Between resting places: back
 * onto the current card.
 */
function settle(g: HTMLElement): void {
  if (!g.isConnected || COL.touching) return;
  const fill = COL.pending;
  if (fill) return fill();
  const top = g.scrollTop;
  if (COL.moving) {
    if (Math.abs(top - COL.moving.to) > 4 && performance.now() < COL.moving.until) return;
    COL.moving = null;
  }
  noteView(g);
  const a = ahead(g);
  if (!a) return;
  if (a.d !== 0) COL.go?.(a.d);
  else if (Math.abs(a.rest - top) > 4) g.scrollTo({ top: a.rest, behavior: reduceMotion() ? 'auto' : 'smooth' });
}

/**
 * Puts the slots in the box: the view stays where it was, then moves on to the current card (at once when
 * `instant`). While a finger is down it waits for the next rest (`settle`).
 */
function fillColumn(g: HTMLElement, list: HTMLElement[], views: Map<number, StageView>, instant: boolean): void {
  if (COL.touching && g.isConnected) {
    COL.pending = () => fillColumn(g, list, views, instant);
    return;
  }
  COL.pending = null;
  COL.views = views;
  COL.shown = 0;
  const was = COL.anchor;
  g.replaceChildren(...list);
  const place = () => {
    const cur = list.find((s) => s.dataset.d === '0')!;
    // A card that comes twice in the column is taken where it is nearest to the current card.
    const dist = (s: HTMLElement) => Math.abs(Number(s.dataset.d));
    const from = was ? list.filter((s) => s.dataset.key === was.key).sort((a, b) => dist(a) - dist(b))[0] : undefined;
    if (from && from !== cur && !instant && !from.classList.contains('locked')) {
      COL.moving = { to: cur.offsetTop, until: performance.now() + 1500 };
      g.scrollTop = from.offsetTop + was!.offset;
      g.scrollTo({ top: cur.offsetTop, behavior: reduceMotion() ? 'auto' : 'smooth' });
    } else {
      g.scrollTop = cur.offsetTop + (from === cur ? was!.offset : 0);
    }
    noteView(g);
  };
  // A new screen puts the box into the page only after this; place it then.
  if (g.isConnected) place();
  else queueMicrotask(place);
}

/** A slot of the column, `d` cards from the current one (negative: before it); its role names that for CSS and tests. */
function slot(key: string, d: number, content: HTMLElement[], locked = false): HTMLElement {
  const role = d < 0 ? 'prev' : d > 0 ? 'next' : 'cur';
  return h(`div.slot.${role}${d === 0 ? '.lit' : ''}${locked ? '.locked' : ''}`, {
    'data-key': key, 'data-d': String(d), inert: d !== 0, 'aria-hidden': d !== 0 ? 'true' : undefined,
  }, content);
}

const cardKey = (c: Card) => `card:${c.flow}:${visitKey(c)}`;

/** Another screen of the path as it will look: a card, or the heading of a screen that is no card. No test ids, no actions. */
function peekSlot(app: App, p: Peek, d: number, locked = false): HTMLElement {
  const s = p.screen;
  let body: HTMLElement;
  let key: string;
  if (s.kind === 'card') {
    body = cardBody(app, s.card, null);
    key = cardKey(s.card);
  } else {
    const title = s.kind === 'exit' ? EXIT_TITLE[s.exitKind] : p.title ?? '';
    body = h('div.step', h('h2', title), s.kind === 'exit' ? h('p', s.message) : null);
    key = `screen:${s.kind}:${title}`;
  }
  for (const x of [body, ...body.querySelectorAll('[data-test]')]) x.removeAttribute('data-test');
  return slot(key, d, locked ? [h('div.lockhint', 'Answer above to go on'), body] : [body], locked);
}

/**
 * A card's text: the head row (count, Help), title, text, details, answers and the answer given. `live`: the
 * actions of the current card; null draws a neighbour (a div, so `article.step` is the current card only).
 *
 * A tutorial's problem answers are never all in the card: one chip at the end of the step text
 * (the card's short question) opens them in a sheet (`answerSheet`). A picked one's fix takes the step text's place
 * and its solution loops in 3D (`cardParts`); the chip then shows the picked answer.
 *
 * A routine check's problem answer (R2Finding) takes the card's place: what was seen, what it
 * means, the to-do it makes, and the two ways on (`finding`). `left`: the checks not looked at yet.
 */
function cardBody(app: App, card: Card, live: { tap: (id: string) => void; textOnly: boolean; confirming?: boolean; left?: number } | null): HTMLElement {
  const chosenBtn = card.buttons.find((b) => b.id === card.chosen);
  const textOnly = live?.textOnly ?? app.store.data.textOnly;
  // Right after a good answer that moves on by itself, the answers stay, the tapped one filled.
  const confirming = !!live?.confirming;
  const inSheet = card.flowKind === 'tutorial' && card.buttons.length > 0;
  const fixing = inSheet && chosenBtn !== undefined;
  // Solutions play by themselves in 3D; in text-only mode their captions stand in.
  const captions = textOnly && card.chosen !== undefined && card.solution?.length ? h('div.solution', card.solution.map((a: any) => h('span', `▶ ${a.caption ?? ''}`))) : null;
  const again = h('button.link', { 'data-test': 'again', onclick: live ? () => app.act((x) => x.untap()) : undefined }, 'Choose again');
  const head = h('div.cardhead',
    h('span.count', icon(KIND[card.flowKind].icon), countText(card)),
    h('button.cardhelp', { 'aria-label': 'Help', 'aria-haspopup': 'dialog', 'data-test': 'help', onclick: live ? () => app.openOverlay({ k: 'help' }) : undefined }, icon(ICON.help)),
  );
  if (card.flowKind === 'routine' && card.chosenTone === 'bad' && !confirming) return finding(app, card, live, head, again, captions);
  const verdict = card.chosen !== undefined && !confirming && !inSheet
    ? h(`div.verdict.${card.chosenTone === 'bad' ? 'bad' : card.chosenTone === 'good' ? 'good' : 'info'}`, { 'data-test': 'verdict' },
      h('b', card.chosenTone === 'bad' ? (card.nextEnabled && !card.nextAnswers ? 'Take note' : 'Fix this first') : 'Your answer'),
      h('strong', chosenBtn?.label ?? ''),
      card.chosenText ? h('p', card.chosenText) : null,
      h('div.actions', again),
      captions,
    )
    : null;
  if (card.turn) {
    return h(live ? 'article.step' : 'div.step', { 'data-test': `card-${card.id}`, 'data-flow': card.flowKind }, head, turnBox(app, card.turn, captions));
  }
  // The card starts with a row: the flow's symbol and the count in its colour, Help as a bare "?"
  // (feedback is in Help). The tools are on the tools screen, not on the card.
  return h(live ? 'article.step' : 'div.step', { 'data-test': `card-${card.id}`, 'data-flow': card.flowKind },
    head,
    card.jumped ? h('p.jumpnote', 'You jumped ahead in this guide to put the bike back.') : null,
    card.warnings.map((w) => h('div.standing', w)),
    h('h2', card.title, card.safety ? h('span.tag', { 'data-test': 'safety-tag' }, 'Safety') : null),
    fixing ? [h('span.fixlabel', 'Fix'), card.chosenText ? h('p.fix', card.chosenText) : null] : h('p', card.text),
    card.details.map((d) => h('p.detail', d)),
    fixing ? captions : null,
    card.count ? countBox(app, card.count, !!live) : null,
    card.ask && !card.ask.chosen
      ? h('div.q', h('div.kicker', card.ask.question), card.ask.buttons.map((b) => h('button.opt', { 'data-test': `btn-${b.id}`, onclick: live ? () => live.tap(b.id) : undefined }, b.label)))
      : null,
    inSheet
      ? h(`button.askchip${fixing ? '.on' : ''}`, { 'data-test': 'ask-chip', 'aria-haspopup': 'dialog', onclick: live ? () => app.openOverlay({ k: 'answers' }) : undefined },
        h('span', chosenBtn?.label ?? card.question ?? ''), icon(ICON.up))
      : null,
    !inSheet && card.buttons.length && (card.chosen === undefined || confirming)
      ? h('div.q', h('div.kicker', card.question ?? 'What do you see?'), card.buttons.map((b) => h('button.opt', {
        'data-test': `btn-${b.id}`, 'aria-pressed': confirming ? String(b.id === card.chosen) : undefined, disabled: confirming || undefined,
        onclick: live ? () => live.tap(b.id) : undefined,
      }, b.label)))
      : null,
    verdict,
  );
}

/**
 * A routine check's card answered with a problem (R2Finding): "Needs work", what was seen and what
 * it means, the to-do it makes, "Choose again", then "Continue the routine check" (recommended; a swipe means it too)
 * or "See what I found now" (`stopCheck`). With no check left, going on is the result, so there is one way.
 */
function finding(app: App, card: Card, live: { left?: number } | null, head: HTMLElement, again: HTMLElement, captions: HTMLElement | null): HTMLElement {
  const lead = card.chosenLead;
  const left = live?.left ?? 0;
  const go = live ? () => app.advance((x) => x.next(), 'next') : undefined;
  return h(live ? 'article.step.finding' : 'div.step.finding', { 'data-test': `card-${card.id}`, 'data-flow': card.flowKind },
    head,
    card.warnings.map((w) => h('div.standing', w)),
    h('span.kicker.bad', icon(ICON.warn), 'Needs work'),
    h('h2', card.buttons.find((b) => b.id === card.chosen)?.label ?? ''),
    card.chosenText ? h('p', card.chosenText) : null,
    captions,
    lead
      ? h('div.todolead', { 'data-test': 'todo-lead' },
        h('span.ok', icon(ICON.check)),
        h('span.tx', h('span', 'On the to-do list'), h('b', app.c.jobTitle(lead.job))),
        lead.urgency === 'do_not_ride' ? h('span.badge.warn', 'Do not ride') : h('span.badge', 'Soon'))
      : null,
    again,
    h('div.ways',
      left
        ? [
          h('button.btn.next', { 'data-test': 'continue', onclick: go },
            h('b', 'Continue the routine check'), h('span', `${left} ${plural(left, 'check')} left · recommended`)),
          h('button.btn.wide', { 'data-test': 'see-found', onclick: live ? () => app.act((x) => x.stopCheck(), 'next') : undefined }, 'See what I found now'),
        ]
        : h('button.btn.next', { 'data-test': 'continue', onclick: go }, 'See the result'),
    ),
  );
}

/** On a routine check's problem answer: how many checks are not looked at yet, as ending early would list them. */
function checksLeft(j: Journey, card: Card): number {
  if (card.flowKind !== 'routine' || card.chosenTone !== 'bad') return 0;
  const s = j.peek((x) => x.stopCheck()).screen;
  return s.kind === 'todo' ? s.unchecked.length : 0;
}

/** A question card of a diagnosis or the routine check: a good answer moves on by itself. */
const answerMoves = (card: Card) => card.flowKind !== 'tutorial' && card.itemKind === 'inspect';

/**
 * A good answer's moment: the whole screen darkens, a big check springs in and flies into the
 * answered check's segment of the progress bar; the next card comes once it has landed. `key` is the answered card
 * until the next one comes (`timer`), `els` the moment's two layers (on <body>, so no screen update removes them
 * mid-flight): the dark, and above it the check; `land` the segment that lights up when the check lands. While the
 * moment runs, `body.okbar` lifts the progress bar between the two, so it stays bright above the dark (R2OkCollect).
 */
const OK = { key: '', timer: 0, els: [] as HTMLElement[], land: null as { flow: string; i: number; until: number } | null };
/** The next card comes after OK_NEXT_MS, as the check lands; the whole moment lasts OK_MS (as long as .okwash and
 * .okmark in styles.css). Timed like the design board R2OkCollect. */
const OK_NEXT_MS = 1650;
const OK_MS = 1700;

/** The count at the top of the card ("Step 3 of 10"); the flow's symbol beside it names the kind. */
function countText(card: Card): string {
  const p = card.position;
  if (!p) return KIND[card.flowKind].name;
  if (card.detour) return `Extra step, then ${p.n} of ${p.of}`;
  return card.flowKind === 'tutorial' ? `Step ${p.n} of ${p.of}` : card.flowKind === 'diagnosis' ? `${card.kindLabel} ${p.n} of ${p.of}` : `${p.n} of ${p.of}`;
}

/** Swiping is taught until the first move between cards on this device (R2SwipeTeach). */
function taught(app: App): void {
  if (app.store.data.swiped) return;
  app.store.data.swiped = true;
  app.store.save();
}

/**
 * One move by the mouse's pager or a key (`App.onKey`): first the rest of a card taller than the text box, then the
 * next or previous card, as a swipe would. A card waiting for its answer does not go on.
 */
export function moveCard(app: App, dir: 1 | -1): void {
  const s = app.journey?.screen();
  if (s?.kind !== 'card' || OK.key) return;
  const g = COL.guide;
  const cur = g?.querySelector<HTMLElement>(':scope > .cur');
  if (g?.isConnected && cur) {
    const end = cur.offsetTop + Math.max(0, cur.offsetHeight - g.clientHeight);
    const room = Math.round(g.clientHeight * 0.8);
    const behavior = reduceMotion() ? 'auto' : 'smooth';
    if (dir > 0 && g.scrollTop < end - 4) return g.scrollTo({ top: Math.min(end, g.scrollTop + room), behavior });
    if (dir < 0 && g.scrollTop > cur.offsetTop + 4) return g.scrollTo({ top: Math.max(cur.offsetTop, g.scrollTop - room), behavior });
  }
  if (dir > 0 && !s.card.nextEnabled) return;
  taught(app);
  if (dir > 0) app.advance((x) => x.next(), 'next');
  else app.back();
}

/**
 * The sheet of a tutorial card's problem answers (R2TutSheet), opened by the card's chip: every answer, and "None of
 * these", which takes the picked one back. Picking one closes the sheet; the card then shows its fix.
 */
export function answerSheet(app: App): HTMLElement | null {
  const s = app.journey?.screen();
  if (s?.kind !== 'card') return null;
  const card = s.card;
  const pick = (id: string | undefined) => () => {
    app.overlay = null;
    if (id === card.chosen) app.render();
    else app.act((x) => (id === undefined ? x.untap() : x.tap(id)));
  };
  return h('div.card.sheet.answers', { role: 'dialog', 'aria-label': card.question ?? 'Answers' },
    h('i.grab', { 'aria-hidden': 'true' }),
    h('b.t', card.question ?? ''),
    card.buttons.map((b) => h('button.opt', { 'data-test': `btn-${b.id}`, 'aria-pressed': String(b.id === card.chosen), onclick: pick(b.id) }, b.label)),
    // The content has no wording for "it is fine" yet (docs/requests.md, R-14).
    h('button.btn.plain', { 'data-test': 'answer-clear', onclick: pick(undefined) }, 'None of these'),
  );
}

/**
 * The progress beside the text. A diagnosis or routine check counts its checks, one segment each (the current one
 * grey until answered, then the flow's colour when fine, red for a problem; a problem stays red on later cards,
 * `position.bad`); a tutorial fills one bar.
 */
function rail(card: Card, confirming: boolean): HTMLElement {
  const attrs = { role: 'progressbar', 'aria-orientation': 'vertical', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(card.progress * 100) };
  const p = card.position;
  if (card.flowKind === 'tutorial' || !p || p.of > 12) return h('div.progress', attrs, h('i', { style: `height:${Math.round(card.progress * 100)}%` }));
  const land = OK.land && OK.land.flow === card.flow && performance.now() < OK.land.until ? OK.land.i : -1;
  return h('div.progress.segs', attrs, Array.from({ length: p.of }, (_, i) => {
    const now = i === p.n - 1;
    // while the good answer's check is on its way, its segment waits for it (.got: lights up as it lands)
    const state = i < p.n - 1 ? (p.bad?.includes(i + 1) ? 'bad' : i === land ? 'done.got' : 'done') : !now ? '' : card.chosen === undefined || confirming ? 'now' : card.chosenTone === 'bad' ? 'bad' : 'done';
    return h(`b${state ? `.${state}` : ''}`);
  }));
}

/** Takes a good answer's layers off the page. */
function dropOk(): void {
  for (const e of OK.els) e.remove();
  OK.els = [];
  document.body.classList.remove('okbar');
}

/** Ends a good answer's moment at once: its layers go. */
function endOk(): void {
  clearTimeout(OK.timer);
  OK.key = '';
  dropOk();
}

/**
 * Starts a good answer's moment on <body>: the dark and the check, aimed at the answered check's segment (the
 * current one, --fx and --fy from the screen's centre). The layer removes itself when the moment is over.
 */
function startOk(app: App, card: Card): void {
  dropOk();
  const mark = h('span.okmark', icon(ICON.check));
  // Aimed before it is on the page: Safari fixes an animation's var() when it starts, and the check would only
  // shrink in place. The check starts at the centre of the screen (.okfly is fixed over all of it).
  const to = app.root.querySelector('.cardside .progress.segs b.now');
  if (to && card.position) {
    const t = to.getBoundingClientRect();
    const { clientWidth: w, clientHeight: hh } = document.documentElement;
    mark.style.setProperty('--fx', `${(t.left + t.right - w) / 2}px`);
    mark.style.setProperty('--fy', `${(t.top + t.bottom - hh) / 2}px`);
    OK.land = { flow: card.flow, i: card.position.n - 1, until: performance.now() + OK_MS + 500 };
  }
  const els = [h('div.okwash', { 'aria-hidden': 'true', 'data-test': 'answer-ok' }), h('div.okfly', { 'aria-hidden': 'true' }, mark)];
  document.body.append(...els);
  document.body.classList.add('okbar');
  OK.els = els;
  window.setTimeout(() => {
    if (OK.els === els) dropOk();
  }, OK_MS);
}

/** Shows the card on the stage, fills the column, and builds the parts around it that change per card. */
/** What the 3D view shows for a card, with the bike's facts at that card. */
function stageView(app: App, card: Card, facts: Record<string, unknown>): StageView {
  return {
    // the turn helper's turn stops while the user tests
    id: `${card.flow}:${card.id}`, chosen: card.turn ? `${card.chosen}|${card.turn.phase}` : card.chosen, bike: app.bikeName,
    focus: card.stage.focus, show: card.stage.show, view: card.stage.view, animation: card.stage.animation, scene: card.stage.scene, sceneBefore: card.stage.sceneBefore, facts: facts as StageView['facts'],
  };
}

interface CardParts {
  bar: HTMLElement;
  progress: HTMLElement;
  pager: HTMLElement;
  /** the swipe hint on the 3D view and the touch dot over the text, hidden once taught */
  teach: HTMLElement;
  dot: HTMLElement;
}

function cardParts(app: App, j: Journey, card: Card): CardParts {
  const textOnly = app.store.data.textOnly;
  const key = cardKey(card);
  // left before the next card came (Back, close): the moment ends
  if (OK.key && OK.key !== key) endOk();
  const confirming = OK.key === key && card.chosen !== undefined;
  // A tutorial's whole path, as far as it is known without a tap; one card each way elsewhere.
  const far = card.flowKind === 'tutorial' ? Infinity : 1;
  const before = j.peekBack(far);
  const after = j.peekNext(far);
  const next = after[0];
  const views = new Map<number, StageView>();
  if (!textOnly) {
    views.set(0, stageView(app, card, j.bikeFacts));
    before.forEach((p, i) => p.screen.kind === 'card' && views.set(-1 - i, stageView(app, p.screen.card, p.facts)));
    after.forEach((p, i) => p.open && p.screen.kind === 'card' && views.set(1 + i, stageView(app, p.screen.card, p.facts)));
  }
  COL.stage = textOnly ? null : app.stage;
  if (!textOnly) app.stage.show(views.get(0)!);
  // Solutions play by themselves (R2TutFixing): a picked answer's solution loops in the 3D view
  // while the card shows it, from the pick on and again when the card is come back to; not restarted by a screen update.
  const sol = !textOnly && card.chosen !== undefined && card.solution?.length ? card.solution : null;
  // the turn helper's turn changes its way under the same answer
  const solKey = sol ? `${key}|${card.chosen}|${sol.map((a: any) => a.caption).join()}` : '';
  if (sol && solKey !== COL.solKey) app.stage.playSolution(sol);
  COL.solKey = solKey;
  COL.solution = sol;
  const tap = (id: string) => {
    app.act((x) => x.tap(id));
    const s = app.journey?.screen();
    if (s?.kind !== 'card') return;
    // A problem answer in a diagnosis ends it at once, on its most likely cause (R2DiagFound).
    if (s.card.flowKind === 'diagnosis' && s.card.chosenTone === 'bad') return app.advance((x) => x.next(), 'next');
    // A good answer to a check of a diagnosis or the routine check moves on by itself: its moment (OK), with the
    // next card coming in while the check flies (at once, without the moment, with reduced motion). A problem in
    // the routine check stays with its to-do and the two ways on (`finding`).
    if (answerMoves(s.card) && s.card.chosenTone === 'good') {
      const k = cardKey(s.card);
      const go = () => {
        if (OK.key !== k) return;
        OK.key = '';
        const now = app.journey?.screen();
        if (now?.kind === 'card' && cardKey(now.card) === k && now.card.chosen !== undefined) app.advance((x) => x.next(), 'next');
      };
      endOk();
      OK.key = k;
      if (reduceMotion()) go();
      else {
        app.render();
        startOk(app, s.card);
        OK.timer = window.setTimeout(go, OK_NEXT_MS);
      }
    }
  };

  const list = [
    ...before.map((p, i) => peekSlot(app, p, -1 - i)).reverse(),
    slot(key, 0, [cardBody(app, card, { tap, textOnly, confirming, left: checksLeft(j, card) })]),
    ...after.map((p, i) => peekSlot(app, p, 1 + i, !p.open)),
  ];
  // Resting k cards away moves the journey k times, as k swipes one by one would.
  COL.go = (k) => {
    taught(app);
    app.act((x) => {
      for (let i = 0; i < Math.abs(k) && x.screen().kind === 'card'; i++) {
        if (k > 0) x.next();
        else x.backCard();
      }
    }, k > 0 ? 'next' : 'back');
  };
  const g = guideEl();
  fillColumn(g, list, views, app.instant);
  // Taught once (R2SwipeTeach): until the first move on this device, on a card that can go on, the
  // card nudges up to show the top of the next one (.guide.nudging), with a touch dot and the hint; with a mouse the
  // hint says scroll and there is no dot (styles.css). A touch or the wheel stops the nudge (`guideEl`).
  const teaching = !app.store.data.swiped && !!next?.open && !confirming && !(answerMoves(card) && card.chosenTone === 'good');
  g.classList.toggle('nudging', teaching);

  // Closing asks first; what stays, and what is still apart, comes with it.
  const kindName = KIND[card.flowKind].name.toLowerCase();
  const close = () => app.openOverlay({
    k: 'confirm',
    title: `Stop the ${kindName}?`,
    text: [
      ...card.warnings,
      card.flowKind === 'tutorial' ? 'Next time the tutorial starts from the beginning.' : app.flowBike ? 'What you found so far stays on the bike\'s to-do list.' : 'What you found so far is not kept.',
    ].join(' '),
    ok: 'Stop',
    cancel: 'Keep going',
    plain: true,
    run: () => app.closeJourney(),
  });
  // Moving is by swiping only: no Next or Back on cards. With a mouse a small pager at the bottom
  // right of the text, its tooltips naming the keys (R2SwipePointer); on touch CSS hides it.
  const pg = (dir: 1 | -1, label: string, keys: string[], ic: string, off: boolean) =>
    h('button.glass.round.pg', { 'data-test': dir > 0 ? 'pg-next' : 'pg-prev', 'aria-label': label, disabled: off, onclick: () => moveCard(app, dir) },
      icon(ic), h('span.tip', { 'aria-hidden': 'true' }, label, keys.map((k) => h('kbd', k))));
  return {
    // On the 3D view only Close at the top; the count and Help are in the card.
    bar: h('div.stagebar',
      h('button.glass.round', { 'aria-label': 'Close', 'data-test': 'close', onclick: close }, icon(ICON.close)),
      h('span.sp'),
      copyLinkButton(app),
    ),
    progress: rail(card, confirming),
    pager: h('div.pager', { hidden: confirming },
      pg(-1, 'Previous step', ['↑'], ICON.up, false),
      pg(1, 'Next step', ['↓', 'Space'], ICON.down, !card.nextEnabled),
    ),
    teach: h('div.teach.glass', { role: 'status', 'data-test': 'teach', hidden: !teaching },
      icon(ICON.swipe), h('span.ontouch', 'Swipe up for the next step'), h('span.onmouse', 'Scroll for the next step')),
    dot: h('span.touchdot', { 'aria-hidden': 'true', hidden: !teaching }),
  };
}

function renderCard(app: App, j: Journey, card: Card): HTMLElement {
  const textOnly = app.store.data.textOnly;
  const p = cardParts(app, j, card);
  return h('section.screen.cardscreen', { 'data-textonly': String(textOnly) },
    h(`main.app${textOnly ? '.textonly' : ''}`,
      h('div.cardstage', textOnly ? null : app.stage.el, p.bar, p.teach),
      h('section.side.cardside', p.progress, h('div.sidemain', guideEl(), p.dot, p.pager)),
    ),
  );
}

/**
 * From one card to another (or the same card after a tap), the screen is updated in place instead
 * of being built anew, so the text box stays in the page. False when the screen is not a card, or
 * the last screen was not one in the same layout; then the app renders as usual.
 */
export function patchCard(app: App): boolean {
  const s = app.journey?.screen();
  if (!app.journey || s?.kind !== 'card') return false;
  const old = app.root.querySelector<HTMLElement>(':scope > section.cardscreen');
  if (!old || app.root.querySelector(':scope > .modal') || old.dataset.textonly !== String(app.store.data.textOnly) || !COL.guide?.isConnected) return false;
  const p = cardParts(app, app.journey, s.card);
  old.querySelector('.cardstage > .stagebar')?.replaceWith(p.bar);
  old.querySelector('.cardstage > .teach')?.replaceWith(p.teach);
  const bar = old.querySelector<HTMLElement>('.cardside > .progress');
  const fill = bar?.querySelector<HTMLElement>('i');
  const newFill = p.progress.querySelector<HTMLElement>('i');
  if (bar && fill && newFill && !bar.classList.contains('segs') && !p.progress.classList.contains('segs')) {
    // A tutorial's one bar glides to its new value: the same bar, its height changed (CSS transition).
    bar.setAttribute('aria-valuenow', p.progress.getAttribute('aria-valuenow') ?? '');
    fill.style.cssText = newFill.style.cssText;
  } else bar?.replaceWith(p.progress);
  old.querySelector('.sidemain > .touchdot')?.replaceWith(p.dot);
  old.querySelector('.sidemain > .pager')?.replaceWith(p.pager);
  return true;
}

// ---------------------------------------------------------------- exits, job, shop

function renderExit(app: App, s: Extract<Screen, { kind: 'exit' }>): HTMLElement {
  const buttons: (HTMLElement | null)[] = [];
  if (s.canJump) buttons.push(h('button.btn.primary.wide', { 'data-test': 'show-how', onclick: () => app.act((x) => x.exitShowHow(), 'next') }, 'Show me how to put it back'));
  if (s.exitKind === 'not_needed') {
    buttons.push(h(`button.btn${s.canJump ? '' : '.primary'}.wide`, { 'data-test': 'done', onclick: () => app.closeJourney() }, 'Done'));
  } else {
    buttons.push(h(`button.btn${s.canJump ? '' : '.primary'}.wide`, { 'data-test': 'find-shop', onclick: () => app.act((x) => x.exitFindShop()) }, s.ending ? 'Show this to a shop' : 'Find a shop'));
  }
  if (s.exitKind === 'not_covered' || s.ending) buttons.push(h('button.btn.wide', { 'data-test': 'ask', onclick: () => app.openOverlay({ k: 'assistant' }) }, 'Ask the assistant'));
  const head = top(app, app.bikeName, s.exitKind === 'unsafe' ? 'Stop' : 'End of this guide');
  const body = [
    h('h1.h2q', s.ending?.title ?? EXIT_TITLE[s.exitKind]),
    h(`p${s.exitKind === 'unsafe' ? '.note.bad' : ''}`, s.message),
    s.putBack.length ? h('div.section', h('span.eyebrow', 'Still to put back'), h('ul.bul', s.putBack.map((p) => h('li', p)))) : null,
    s.ending?.ride.length ? h('div.section', h('span.eyebrow', 'Riding'), s.ending.ride.map((p) => h('p', p))) : null,
    s.canBack ? h('button.link', { 'data-test': 'back-to-step', onclick: () => app.back() }, 'Back to the step') : null,
  ];
  // With something still apart, the stage shows the bike as it is held now (in the stand, hung,
  // upside down), so the user sees what to undo. Optional: the text reads the same without it.
  if (!s.labels.length || app.store.data.textOnly) return screenWith(head, body, buttons);
  app.stage.show({ id: `exit:${s.labels.join(',')}`, bike: app.bikeName, focus: [], scene: s.scene, facts: (app.journey?.bikeFacts ?? {}) });
  return h('section.screen', head,
    h('main.app.exitapp', app.stage.el, h('section.side', h('div.scroll', body), h('div.cta', buttons))),
  );
}

/** A label inside a sentence: its first letter small, unless the label starts with a name in capitals ("SRAM"). */
const inSentence = (label: string) => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label);

/**
 * What can be done about a job. At the end of a diagnosis (`cause`; R2DiagFound) it is headed by
 * the most likely cause and what the user saw, and Later closes the flow (the finding is already a to-do).
 */
function renderJob(app: App, s: Extract<Screen, { kind: 'job' }>): HTMLElement {
  const saw = s.cause && inSentence(s.cause.saw);
  return screenWith(top(app, app.bikeName, 'What now?'), [
    ...(s.cause
      ? [
        h('span.kicker', { 'data-test': 'cause' }, icon(KIND.diagnosis.icon), 'Diagnosis · most likely cause'),
        h('h1.h2q', s.cause.text),
        h('p.lead', `You saw: ${saw}${/[.!?]$/.test(saw!) ? '' : '.'}${app.flowBike ? ' It is on your to-do list.' : ''}`),
      ]
      : [h('h1.h2q', s.job.title)]),
    s.urgency === 'do_not_ride' ? h('div.note.bad', 'Do not ride the bike until this is fixed.') : null,
    s.cause ? h('span.eyebrow', `What fixes it: ${s.job.title}`) : null,
    s.findings.length && !s.cause ? h('div.section', h('span.eyebrow', 'What was found'), h('ul.bul', s.findings.map((f) => h('li', f)))) : null,
    s.diy
      // in the colour and symbol of the tutorial it leads to
      ? h('button.card.handover', { 'data-test': 'diy', 'data-kind': 'tutorial', onclick: () => app.act((x) => x.jobDiy(), 'next') },
        h('div.top', h('b.t', 'Do it myself'), h('span.kchip', icon(KIND.tutorial.icon), KIND.tutorial.name)),
        h('span.s', `${s.diy.minutes ? `${s.diy.minutes} for this bike` : 'Time depends on your bike'}${s.diy.difficulty ? ` · difficulty ${s.diy.difficulty} of 3` : ''}`),
        s.job.part ? h('span.s', `First we look at one part together: the ${app.c.sourceNames().slot(s.job.part)}.`) : null,
      )
      : h('div.note', 'There is no guide for this yet. A shop can do it.'),
    h('button.card', { 'data-test': 'shop', onclick: () => app.act((x) => x.jobShop(), 'next') },
      h('div.top', h('b.t', 'Take it to a shop'), h('span.badge', s.price === 'no estimate yet' ? 'Price: no estimate yet' : s.price)),
      h('span.s', 'Tell the mechanic:'),
      h('span', `"${s.tell}"`),
    ),
  ], s.cause ? [h('button.btn.wide', { 'data-test': 'later', onclick: () => app.closeJourney() }, 'Later')] : undefined);
}

export function summaryText(s: ShopSummary): string {
  return [
    `Bike: ${s.bike}`,
    ...s.facts.map((f) => `  ${f}`),
    `Job: ${s.title}`,
    s.tell ? `Tell the mechanic: ${s.tell}` : '',
    ...s.findings.map((f) => `Found: ${f}`),
    ...s.extra,
    ...s.stillSet.map((x) => `Still to do before riding: ${x}`),
    s.price ? `Price: ${s.price}` : '',
  ].filter(Boolean).join('\n');
}

function renderShop(app: App, s: ShopSummary): HTMLElement {
  const text = summaryText(s);
  return screenWith(top(app, app.bikeName, 'For the shop'), [
    h('h1.h2q', 'Show this to the mechanic'),
    h('div.card.summary', { 'data-test': 'shop-summary' },
      h('dl',
        h('dt', 'Bike'), h('dd', s.bike),
        h('dt', 'Job'), h('dd', s.title),
        s.tell ? [h('dt', 'Tell them'), h('dd', s.tell)] : null,
        s.price ? [h('dt', 'Price'), h('dd', s.price)] : null,
      ),
      s.findings.length ? h('ul.bul', s.findings.map((f) => h('li', `Found: ${f}`))) : null,
      s.extra.length ? h('ul.bul', s.extra.map((f) => h('li', f))) : null,
      s.facts.length ? h('details', h('summary.s', 'What we know about the bike'), h('ul.bul', s.facts.map((f) => h('li', f)))) : null,
    ),
    s.stillSet.length ? h('div.note.bad', `Before you ride: ${s.stillSet.join(' ')}`) : null,
    h('div.note', 'Finding a shop near you is not built yet in this test build.'),
  ], [
    h('button.btn.wide', { onclick: async () => {
      try {
        await navigator.clipboard.writeText(text);
        app.toast('Copied');
      } catch {
        app.toast('Copy is not available here');
      }
    } }, 'Copy summary'),
    h('button.btn.primary.wide', { 'data-test': 'done', onclick: () => app.closeJourney() }, 'Done'),
  ]);
}
