// The app shell: which view is open, the tab bar, overlays (test notice, assistant, feedback),
// and the active journey. Views render from the store and the journey; nothing here knows any
// repair content.

import type { Content } from '../../../core/content.js';
import { describeJourney, Journey, Session, type Start } from '../../../core/journey.js';
import { decodeLink } from '../../../core/link.js';
import type { Value } from '../../../core/conditions.js';
import type { Bike, Finding } from '../../../core/garage.js';
import { today, type Store } from '../engine/store.js';
import { h, icon, ICON } from '../dom.js';
import { currentLink } from './dev.js';
import { answerSheet, moveCard, patchCard, renderJourney, toolSheet } from './flow.js';
import { partSheet, type PartSheet } from './part.js';
import { bikeBack, bikeEscape, bikeKey, bikeShown, leaveBike, patchBike, renderBike } from './bike.js';
import type { BikeState } from './bike-parts.js';
import { renderDoor, renderGarage, renderHome, renderNotes, renderShopTab, type DoorKind } from './home.js';
import { placeSoon, assistantButton } from './assistant.js';
import { attachEdgeBack } from './edge.js';
import { pickBack, renderPick, type PickStep } from './pick.js';
import { addBack, renderAdd, type AddState } from './addbike.js';
import type { Stage } from '../stage/types.js';
import { APP_VERSION } from '../version.js';

export type View =
  | { k: 'home' }
  /** behind a door on Care: the routine checks, the symptoms or the guides */
  | { k: 'door'; kind: DoorKind }
  | { k: 'garage' }
  /** `s`: what the page has open; without it, its main screen (ui/bike.ts) */
  | { k: 'bike'; id: string; s?: BikeState }
  /** the garage's "Add a bike": brand, model, version, year, then size and colour (ui/addbike.ts) */
  | { k: 'add'; s: AddState }
  | { k: 'shop' }
  | { k: 'notes' }
  /** the first screen of a flow: which bike, and for an unknown bike how to describe it */
  | { k: 'pick'; start: Start; step: PickStep }
  | { k: 'journey' };

type Overlay =
  | null
  | { k: 'notice' }
  /** `question`: what the user typed in Help, if anything */
  | { k: 'assistant'; question?: string }
  | { k: 'feedback' }
  /** the card's Help: why and how, the assistant, feedback */
  | { k: 'help' }
  /** what a tool is and what else works: the i on a tile of the tools screen */
  | { k: 'tool'; id: string }
  /** a tutorial card's problem answers, opened by its chip (`answerSheet` in flow.ts) */
  | { k: 'answers' }
  /** a sheet of the finder (ui/part.ts) */
  | { k: 'part'; sheet: PartSheet }
  /** a warning before something that cannot be undone; `plain`: the ok button is not red (stopping, not deleting) */
  | { k: 'confirm'; title: string; text: string; ok: string; cancel?: string; plain?: boolean; run: () => void };

export class App {
  view: View = { k: 'home' };
  journey: Journey | null = null;
  /** one sitting per garage bike (content-model.md: never the same check twice); an unknown bike starts a fresh one each time */
  private sessions = new Map<string, Session>();
  /** where Back on the first screen of the journey returns to */
  private origin: View = { k: 'home' };
  /** the sitting of the open journey */
  private sitting = new Session();
  /** the garage bike of the open flow: the one it started on, or the one the keep screen created */
  flowBike: Bike | null = null;
  /** the last garage result written to the store (JSON), so only a change is written */
  private applied = '';
  /** while true, moves never reach the garage or the sitting (a flow reproduced from a link) */
  replay = false;
  overlay: Overlay = null;
  /** direction of the last card move */
  moved: 'next' | 'back' | null = null;
  private toastTimer = 0;

  constructor(
    readonly c: Content,
    readonly store: Store,
    readonly root: HTMLElement,
    readonly stage: Stage,
  ) {
    if (!store.data.noticeSeen) this.overlay = { k: 'notice' };
    document.addEventListener('keydown', (e) => this.onKey(e));
    // The assistant button keeps clear of buttons that scroll under it.
    document.addEventListener('scroll', () => placeSoon(this), true);
    window.addEventListener('resize', () => placeSoon(this));
    attachEdgeBack(this);
    // The browser's own back (a button, or an edge swipe in Safari) goes back in the app too.
    window.addEventListener('popstate', () => {
      this.sentinel = false;
      if (performance.now() - this.lastEdgeBack < 700) return;
      this.goBack(true);
    });
  }

  /** a history entry the browser's back button can pop instead of leaving the app */
  private sentinel = false;
  /** when our own edge swipe last went back, so the browser's gesture is not counted twice */
  lastEdgeBack = -1e9;

  /** What Back does on this screen, or null where there is nowhere to go back to (the main tabs). */
  backTarget(): (() => void) | null {
    if (this.overlay) return this.overlay.k === 'notice' ? null : () => this.closeOverlay();
    switch (this.view.k) {
      case 'journey':
        return this.journey ? () => this.back() : null;
      case 'pick':
        return () => pickBack(this, this.view as Extract<View, { k: 'pick' }>);
      case 'bike':
        return bikeBack(this, this.view, () => this.go({ k: 'garage' }));
      case 'add':
        return () => addBack(this, (this.view as Extract<View, { k: 'add' }>).s);
      case 'door':
        return () => this.go({ k: 'home' });
      default:
        return null;
    }
  }

  /** Does what the back arrow does; false on a main tab. `instant`: the screen has already moved away (the browser's own back gesture), so the card column does not scroll there. */
  goBack(instant = false): boolean {
    const t = this.backTarget();
    this.instant = instant;
    try {
      t?.();
    } finally {
      this.instant = false;
    }
    return !!t;
  }

  /** set while a move should show the new card at once, without the card column's scroll */
  instant = false;

  /** A card move (the mouse's pager, the keys, Back). The card column scrolls to the new card by itself (`ui/flow.ts`). */
  advance(fn: (j: Journey) => void, dir: 'next' | 'back'): void {
    this.act(fn, dir);
  }

  go(view: View): void {
    this.view = view;
    this.render();
  }

  /** A flow starts by choosing the bike, unless it is opened from a bike (a to-do item). */
  start(start: Start, bike?: Bike): void {
    if (bike) this.run(start, bike, {}, this.view);
    else this.go({ k: 'pick', start, step: { k: 'list' } });
  }

  /** Starts the journey on a garage bike, or on an unknown bike (null) with facts given so far and the catalog model it was named by. */
  run(start: Start, bike: Bike | null, preset: Record<string, Value>, origin: View, spec?: Bike['spec']): void {
    let session = bike ? this.sessions.get(bike.id) : undefined;
    if (!session) {
      session = new Session();
      if (bike) this.sessions.set(bike.id, session);
    }
    this.sitting = session;
    this.replay = false;
    this.flowBike = bike;
    const journey = new Journey(this.c, { bike, tools: this.store.data.tools, session, date: today(), preset, ...(spec && !bike ? { spec } : {}) }, start);
    this.journey = journey;
    this.applied = JSON.stringify(journey.garage());
    // The first screen may already record findings (a diagnosis answers from the sitting); they are saved at once.
    journey.screen();
    this.commit();
    this.origin = origin;
    this.moved = null;
    this.view = { k: 'journey' };
    this.render();
  }

  /**
   * Writes what the journey says the garage should hold into the store and the sitting, when it changed.
   * Never while a flow is replayed.
   */
  private commit(): void {
    const j = this.journey;
    if (!j || this.replay) return;
    const g = j.garage();
    this.sitting.answers = g.session.answers;
    this.sitting.unknown = g.session.unknown;
    const now = JSON.stringify(g);
    if (now === this.applied) return;
    this.applied = now;
    this.flowBike = this.store.apply(g, this.flowBike?.id ?? null) ?? this.flowBike;
  }

  /** The keep screen saved an unknown bike: later flows on it share its sitting. */
  adoptSession(bike: Bike): void {
    if (this.replay) return;
    if (!this.sessions.has(bike.id)) this.sessions.set(bike.id, this.sitting);
  }

  /** The flow was started from the bike picker, so the user can pick another bike for it. */
  get canChangeBike(): boolean {
    return this.origin.k === 'pick';
  }

  /** Back to the bike picker, then into the same flow on the bike chosen there. */
  changeBike(): void {
    if (this.origin.k !== 'pick') return;
    const start = this.origin.start;
    this.replay = false;
    this.journey = null;
    this.go({ k: 'pick', start, step: { k: 'list' } });
  }

  openTodo(bike: Bike, f: Finding): void {
    this.start({ job: f.job!, urgency: f.urgency, params: f.pos ? { pos: f.pos } : {} }, bike);
  }

  /** Name of the bike in the open flow, for headers. */
  get bikeName(): string {
    return this.journey?.bikeName ?? '';
  }

  /** Runs an action on the journey and re-renders. */
  act(fn: (j: Journey) => void, moved: 'next' | 'back' | null = null): void {
    if (!this.journey) return;
    fn(this.journey);
    // Reading the screen can still record findings (a diagnosis starts on its first check), so it comes before the write.
    const closed = this.journey.screen().kind === 'closed';
    this.commit();
    this.moved = moved;
    if (closed) this.closeJourney();
    else this.render();
  }

  /** Back by hand; from the first screen of a journey, back leaves it. */
  back(): void {
    if (!this.journey) return;
    if (!this.journey.canBack) {
      if (this.replay) return this.leaveReplay();
      this.journey = null;
      this.go(this.origin);
      return;
    }
    // On a card, Back goes to the previous card, not just to the same card before its tap.
    this.advance((j) => j.backCard(), 'back');
  }

  /**
   * Opens the flow a link holds (`location.hash`, see `core/link.ts`), read-only: `replay` stays true and
   * the store was made over `readOnlyKV`, so nothing reaches localStorage. A link that cannot be read, or
   * was made with other content, says so in a toast; the flow then shows as far as it could be reproduced.
   */
  openLink(hash: string): void {
    this.replay = true;
    this.journey = null;
    this.flowBike = null;
    this.origin = { k: 'home' };
    this.view = { k: 'home' };
    const link = decodeLink(hash);
    if (!link) {
      this.toast('This link cannot be read. The app is open on the home screen.', 6000);
      this.render();
      return;
    }
    let journey: Journey | null = null;
    let failed = false;
    try {
      const r = Journey.replay(this.c, link.recording);
      journey = r.journey;
      failed = !!r.error;
    } catch {
      // a start the content does not know: there is no journey to show
      failed = true;
    }
    if (failed || link.hash !== this.c.bundle.content_hash) {
      this.toast('This link was made with different content. The screen may differ.', 6000);
    }
    if (journey) {
      this.sitting = new Session();
      this.journey = journey;
      this.moved = null;
      this.view = { k: 'journey' };
    }
    this.render();
  }

  /** A replayed flow ends by loading the page again without the link, so the real garage takes over. */
  private leaveReplay(): void {
    location.replace(location.pathname + location.search);
  }

  closeJourney(): void {
    if (this.replay) return this.leaveReplay();
    this.journey = null;
    this.view = { k: 'home' };
    this.render();
  }

  /** The warning before a bike is deleted; after() runs once it is gone. */
  confirmDelete(b: Bike, after?: () => void): void {
    this.openOverlay({
      k: 'confirm',
      title: `Delete ${b.name}?`,
      text: 'Its facts, findings and to-do items are deleted from this phone. This cannot be undone.',
      ok: 'Delete',
      run: () => {
        this.store.removeBike(b.id);
        after?.();
        this.toast(`Deleted "${b.name}"`);
      },
    });
  }

  toast(msg: string, ms = 2600): void {
    let t = document.querySelector<HTMLElement>('.toast');
    if (!t) {
      t = h('div.toast', { role: 'status' });
      document.body.append(t);
    }
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (t!.hidden = true), ms);
  }

  /** No button calls this (users need no text-only switch); tests and probes do. */
  setTextOnly(on: boolean): void {
    this.store.data.textOnly = on;
    this.store.save();
    this.render();
  }

  private onKey(e: KeyboardEvent): void {
    if (this.overlay) {
      if (e.key === 'Escape') {
        this.overlay = null;
        this.render();
      }
      return;
    }
    if (this.view.k === 'bike' && e.key === 'Escape') bikeEscape(this, this.view);
    if (this.view.k !== 'journey' || !this.journey) return;
    const target = e.target as HTMLElement;
    if (target && /^(INPUT|TEXTAREA)$/.test(target.tagName)) return;
    if (this.journey.screen().kind !== 'card' || e.ctrlKey || e.metaKey || e.altKey) return;
    // Between cards (the pager's tooltips name these keys): down, Space, Page Down and right go
    // on, up, Page Up and left go back, one card per press (the rest of a tall card first). The app moves, not the
    // browser's own scrolling, so a press never counts twice. Space on a button still presses it.
    const on = ['ArrowDown', 'PageDown', 'ArrowRight'].includes(e.key) || (e.key === ' ' && !/^(BUTTON|A|SELECT)$/.test(target?.tagName ?? ''));
    const back = ['ArrowUp', 'PageUp', 'ArrowLeft'].includes(e.key);
    if (!on && !back) return;
    e.preventDefault();
    if (!e.repeat) moveCard(this, on ? 1 : -1);
  }

  // ------------------------------------------------------------ render

  render(): void {
    // The open flow's colour (palette.css): on <html>, so overlays and the 3D view take it too.
    const kind = this.view.k === 'journey' ? this.journey?.kind : undefined;
    if (kind) document.documentElement.dataset.kind = kind;
    else delete document.documentElement.dataset.kind;
    // From card to card the screen is updated in place, so the text box (and a touchpad gesture on it) lives on.
    if (this.view.k === 'journey' && !this.overlay && patchCard(this)) {
      this.root.dataset.view = this.viewKey();
      placeSoon(this);
      return;
    }
    // The bike page stays in place too, also under an overlay.
    if (this.view.k === 'bike' && patchBike(this, this.view)) {
      this.root.dataset.view = this.viewKey();
      this.root.querySelector(':scope > .modal')?.remove();
      this.finish();
      return;
    }
    const keepScroll = this.root.querySelector<HTMLElement>('.scroll')?.scrollTop ?? 0;
    const sameView = this.root.dataset.view === this.viewKey();
    // The bike page owns the 3D stage while it is open; any other screen lets it go (a card takes it by itself).
    if (this.view.k !== 'bike') leaveBike(this);
    this.root.replaceChildren();
    this.root.dataset.view = this.viewKey();
    let screen: HTMLElement;
    switch (this.view.k) {
      case 'home':
        screen = renderHome(this);
        break;
      case 'garage':
        screen = renderGarage(this);
        break;
      case 'bike':
        screen = renderBike(this, this.view) ?? renderGarage(this);
        break;
      case 'add':
        screen = renderAdd(this, this.view.s);
        break;
      case 'shop':
        screen = renderShopTab(this);
        break;
      case 'notes':
        screen = renderNotes(this);
        break;
      case 'door':
        screen = renderDoor(this, this.view.kind);
        break;
      case 'pick':
        screen = renderPick(this, this.view);
        break;
      case 'journey':
        screen = this.journey ? renderJourney(this, this.journey) : renderHome(this);
        break;
    }
    this.root.append(screen);
    if (this.view.k === 'bike') bikeShown();
    // A door's list, like the screens of a flow, the form that adds a bike and the bike page, has no tab bar.
    if (['home', 'garage', 'shop', 'notes'].includes(this.view.k)) this.root.append(this.tabbar());
    this.root.append(assistantButton(this));
    this.finish();
    if (sameView) {
      const sc = this.root.querySelector<HTMLElement>('.scroll');
      if (sc) sc.scrollTop = keepScroll;
    }
  }

  /** What every redraw ends with: the overlay, the assistant's place, a history entry for Back. */
  private finish(): void {
    if (this.overlay) this.root.append(this.renderOverlay());
    placeSoon(this);
    if (this.backTarget() && !this.sentinel) {
      history.pushState({ bikeApp: 1 }, '');
      this.sentinel = true;
    }
  }

  private viewKey(): string {
    if (this.view.k === 'journey' && this.journey) {
      const s = this.journey.screen();
      return `journey:${s.kind}:${s.kind === 'card' ? s.card.id : s.kind === 'question' ? s.key : ''}`;
    }
    if (this.view.k === 'pick') return `pick:${this.view.step.k}`;
    if (this.view.k === 'door') return `door:${this.view.kind}`;
    if (this.view.k === 'add') return `add:${this.view.s.step}`;
    return this.view.k === 'bike' ? bikeKey(this.view) : this.view.k;
  }

  private tabbar(): HTMLElement {
    const tab = (k: View['k'], label: string, ic: string) =>
      h('button', { 'data-tab': k, 'aria-current': this.view.k === k ? 'page' : 'false', onclick: () => this.go({ k } as View) }, icon(ic), label);
    return h('nav.tabbar', { 'aria-label': 'Main' },
      tab('home', 'Care', ICON.care),
      tab('garage', 'Garage', ICON.garage),
      tab('shop', 'Shop', ICON.shop),
      tab('notes', 'Notes', ICON.notes),
    );
  }

  openOverlay(o: Overlay): void {
    this.overlay = o;
    this.render();
  }

  private closeOverlay = () => {
    this.overlay = null;
    this.render();
  };

  /**
   * The card's Help: why the card matters and how to tell or do it (the content's help texts),
   * the assistant ("Stuck? Ask.", a premium feature later), and for testers a way to leave feedback on this screen.
   */
  private helpSheet(): HTMLElement {
    const s = this.journey?.screen();
    const card = s?.kind === 'card' ? s.card : null;
    const q = h('input.text', { placeholder: 'Type your question…', 'aria-label': 'Your question for the assistant', enterkeyhint: 'send' }) as HTMLInputElement;
    const ask = () => this.openOverlay({ k: 'assistant', question: q.value.trim() || undefined });
    q.addEventListener('keydown', (e) => e.key === 'Enter' && ask());
    return h('div.card.sheet', { role: 'dialog', 'aria-label': 'Help' },
      h('div.top', h('b.t', card?.title ?? 'Help'), h('button.ib', { 'aria-label': 'Close', 'data-test': 'help-close', onclick: this.closeOverlay }, icon(ICON.close))),
      card?.help.why ? h('div.section', h('span.eyebrow', 'Why this matters'), h('p', { 'data-test': 'help-why' }, card.help.why)) : null,
      card?.help.how ? h('div.section', h('span.eyebrow', card.itemKind === 'inspect' || card.buttons.length ? 'How to tell' : 'How to do it'), h('p', { 'data-test': 'help-how' }, card.help.how)) : null,
      h('div.askcard', { 'data-test': 'help-ask' },
        h('div.askhead', icon(ICON.ai), h('span', h('b', 'Stuck? Ask.'), h('small', 'Knows your bike and this step'))),
        h('div.inl', q, h('button.btn.primary.send', { 'aria-label': 'Ask', onclick: ask }, icon(ICON.send))),
      ),
      h('button.li.fbrow', { 'data-test': 'help-feedback', onclick: () => this.openOverlay({ k: 'feedback' }) },
        h('span.tx', h('b', 'Something wrong on this screen?'), h('span', 'Tell us')),
      ),
    );
  }

  private renderOverlay(): HTMLElement {
    const o = this.overlay!;
    const modal = (card: HTMLElement) => h('div.modal', { onclick: (e: Event) => e.target === e.currentTarget && o.k !== 'notice' && this.closeOverlay() }, card);
    if (o.k === 'notice') {
      return modal(h('div.card', { role: 'dialog', 'aria-label': 'Test build' },
        h('span.eyebrow', 'Test build'),
        h('b.t', 'Please read this first'),
        h('p', this.c.notice),
        h('p.s', 'Do not rely on these steps for brakes, wheels or anything else that keeps you safe. When in doubt, ask a bike shop.'),
        h('p.s', 'Spotted something odd? On any step, tap Help, then "Tell us". You find all notes in the Notes tab.'),
        // Every model in the parts library (player/public/parts/CREDITS.txt) is credited here while its parts ship; never
        // drop one. The touring bike's licence (CC BY 4.0) requires it; the hardtail is used with its creator's written permission. The Canyon is CC BY 4.0 too.
        // The rigid fork's model ships no part, so CREDITS.txt does not list it; it is credited while stage/fork.ts follows its shape.
        h('p.s', { 'data-test': 'credits' },
          '3D parts based on "Rigid Bike [Touring Bike]" (',
          h('a', { href: 'https://skfb.ly/pAzTT', target: '_blank', rel: 'noopener' }, 'https://skfb.ly/pAzTT'),
          ') by Mohamed Farhan, licensed under CC BY 4.0 (',
          h('a', { href: 'http://creativecommons.org/licenses/by/4.0/', target: '_blank', rel: 'noopener' }, 'http://creativecommons.org/licenses/by/4.0/'),
          '), and on "fv1 - HARDTAIL by FEHE" (',
          h('a', { href: 'https://grabcad.com/library/fv1-hardtail-by-fehe-1', target: '_blank', rel: 'noopener' }, 'https://grabcad.com/library/fv1-hardtail-by-fehe-1'),
          ') by fehe, used with the creator\'s written permission, and on "Roadbike / Bicycle Canyon Endurace CF" (',
          h('a', { href: 'https://skfb.ly/oUH9B', target: '_blank', rel: 'noopener' }, 'https://skfb.ly/oUH9B'),
          ') by mmaarriioo, licensed under CC BY 4.0. Changed: split into parts, simplified, re-oriented. The rigid fork is modelled on the one of "Road Bike" (',
          h('a', { href: 'https://sketchfab.com/3d-models/road-bike-cb03b0657fbc4693b59194124ba713db', target: '_blank', rel: 'noopener' }, 'https://sketchfab.com/3d-models/road-bike-cb03b0657fbc4693b59194124ba713db'),
          ') by tanity, licensed under CC BY 4.0; redrawn, no part of the model is included.'),
        // The fonts' licence (SIL OFL 1.1) travels with the files: their texts are in public/fonts/.
        h('p.s', { 'data-test': 'credits-fonts' },
          'Fonts, licensed under the SIL Open Font License 1.1: ',
          h('a', { href: './fonts/OFL-barlow-condensed.txt', target: '_blank', rel: 'noopener' }, 'Barlow Condensed'), ', ',
          h('a', { href: './fonts/OFL-jetbrains-mono.txt', target: '_blank', rel: 'noopener' }, 'JetBrains Mono'), ', ',
          h('a', { href: './fonts/OFL-source-sans-3.txt', target: '_blank', rel: 'noopener' }, 'Source Sans 3'), '.'),
        h('button.btn.primary.wide', { 'data-test': 'notice-ok', onclick: () => {
          this.store.data.noticeSeen = true;
          this.store.save();
          this.closeOverlay();
        } }, 'I understand'),
      ));
    }
    if (o.k === 'confirm') {
      return modal(h('div.card', { role: 'alertdialog', 'aria-label': o.title },
        h('b.t', o.title),
        h('p', o.text),
        h('div.row2',
          h('button.btn', { 'data-test': 'confirm-cancel', onclick: this.closeOverlay }, o.cancel ?? 'Cancel'),
          h(o.plain ? 'button.btn.primary' : 'button.btn.danger', { 'data-test': 'confirm-ok', onclick: () => {
            this.overlay = null;
            o.run();
            this.render();
          } }, o.ok),
        ),
      ));
    }
    if (o.k === 'assistant') {
      const ctx = this.journey?.context() ?? { facts: {}, state: [], path: [] };
      const lines = [
        `Bike: ${this.journey?.bikeName ?? '(none chosen)'}`,
        `Flow: ${ctx.flow ?? '(none)'}`,
        `Step: ${ctx.item ?? '(none)'}`,
        `Unit: ${ctx.unit ?? '(none)'}`,
        `Facts: ${Object.entries(ctx.facts).map(([k, v]) => `${k}=${v}`).join(', ') || '(none)'}`,
        `Taken apart / not ready to ride: ${ctx.state.join(', ') || '(nothing)'}`,
        `Path so far: ${ctx.path.join(' > ') || '(nothing yet)'}`,
      ];
      return modal(h('div.card', { role: 'dialog', 'aria-label': 'Assistant' },
        h('span.eyebrow', 'Assistant'),
        h('b.t', 'Not connected yet'),
        h('p.s', 'In the real app the assistant answers questions about the step you are on. It would receive this:'),
        h('div.kv', [o.question ? `Question: ${o.question}` : '', ...lines].filter(Boolean).join('\n')),
        h('button.btn.wide', { onclick: this.closeOverlay }, 'Close'),
      ));
    }
    if (o.k === 'help') return modal(this.helpSheet());
    if (o.k === 'tool') return modal(toolSheet(this, o.id, this.closeOverlay));
    if (o.k === 'part') return modal(partSheet(this, o.sheet, this.closeOverlay));
    if (o.k === 'answers') return modal(answerSheet(this) ?? h('div.card', h('button.btn', { onclick: this.closeOverlay }, 'Close')));
    // feedback
    const ctx = this.journey?.context() ?? { facts: {}, state: [], path: [] };
    const ta = h('textarea.text', { placeholder: 'What is unclear, wrong or missing here?', 'aria-label': 'Your note', 'data-test': 'note-text' }) as HTMLTextAreaElement;
    return modal(h('div.card', { role: 'dialog', 'aria-label': 'Feedback' },
      h('span.eyebrow', `Note on ${ctx.unit ?? 'this screen'}`),
      h('b.t', 'Leave a note'),
      ta,
      h('div.row2',
        h('button.btn', { onclick: this.closeOverlay }, 'Cancel'),
        h('button.btn.primary', { 'data-test': 'note-save', onclick: () => {
          const text = ta.value.trim();
          if (!text) return;
          this.store.addNote({
            id: `n${Date.now().toString(36)}`,
            date: new Date().toISOString(),
            text,
            unit: ctx.unit,
            title: ctx.title,
            link: currentLink(this) ?? undefined,
            lines: this.journey ? describeJourney(this.journey) : [],
            bike: this.journey?.bikeName ?? '(none chosen)',
            content_hash: this.c.bundle.content_hash,
            version: APP_VERSION,
          });
          this.overlay = null;
          this.render();
          this.toast('Note saved. Thank you.');
        } }, 'Save note'),
      ),
    ));
  }
}
