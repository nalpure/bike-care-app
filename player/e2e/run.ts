// Browser tests: builds the player, serves dist/ and drives it in headless Chromium on a phone-sized
// screen. Small tests, each there because only a real browser can show what it checks (the
// walker tests in `npm test` cover the content and the flow logic):
//
//   start-up                  the built app opens, bundle.json loads, the home screen shows, and the
//                             page logs no console error and no page error
//   extras/navigation         menu, swipe up/down between cards, back by edge swipe and browser back,
//                             the assistant button, the card screen (help, close, an answer that moves on)
//   road-bike-stand/chain-falls-off-on-test-ride
//                             one profile journey with the 3D view, portrait and landscape; it must end
//                             where the check (run in memory, nothing read from build/) says it ends
//   extras/two-views          two 3D views sharing one renderer (stage-dev.html)
//   extras/link               a link to a card opens it read-only; a link made with other content warns
//   extras/tutorial           a tutorial card with a mouse: the pager, the hint, the answers' sheet and the fix
//   extras/quick-swipe        quick swipes in a row, before the column comes to rest, each go one card on
//   extras/full-screen        a card's 3D view: turned in place, the next card flies from there, full screen
//                             covers the screen with its help and Focus / Bike, closing it resets the view
//   extras/ends               a problem answer: a diagnosis's most likely cause, the routine check's two ways on
//
// Screenshots of every screen go to scratch/shots/e2e/ (npm run shots uses scratch/shots/slow/).
//
//   npm run test:e2e                  all of the above
//   npm run test:e2e -- --no-build    reuse dist/
//   npm run test:e2e -- --only nav    only the tests whose id contains one of the comma-separated
//                                     words (`start-up`, `navigation`, `road-bike-stand/`), for re-runs while fixing
//
// The 3D view is drawn in software here (no graphics card), which is what makes this slow and
// keeps the machine busy. So the profile journey is the only walk that keeps the 3D view.
// When to run it: the `verify` skill.

import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runCheck } from '../../tools/lib/run.js';
import { chromium, type Page } from 'playwright';
import YAML from 'yaml';

const REPO = resolve(import.meta.dirname, '../..');
/** The check, run once in memory: the expected endings and the bundle the app is compared with. */
const CHECK = runCheck(REPO, { write: false });
if (!CHECK.bundle) { console.error('The check found errors; run npm run check.'); process.exit(2); }
const SHOTS = join(REPO, 'scratch/shots/e2e');
/** E2E_PORT: another port, when agents in other worktrees run their browser tests at the same time */
const PORT = Number(process.env.E2E_PORT ?? 4179);
const URL = `http://localhost:${PORT}/`;

interface Result { id: string; ending: string; expected: string; error?: string }

/** The profile journey of the browser run: a diagnosis with a stand, ending on the unsafe stop of the test ride. */
const JOURNEY = { profile: 'road-bike-stand', id: 'chain-falls-off-on-test-ride' };

function expectedEndings(): Map<string, string> {
  const out = new Map<string, string>();
  for (const [id, p] of CHECK.profiles) for (const r of p.results) out.set(`${id}|${r.title}`, r.ending);
  return out;
}

async function view(page: Page): Promise<string> {
  return (await page.locator('#root').getAttribute('data-view')) ?? '';
}

/** The screen once it is no longer `from`: the card column moves on only when its scroll has come to rest. */
async function viewAfter(page: Page, from: string, ms = 3000): Promise<string> {
  const end = Date.now() + ms;
  let v = await view(page);
  while (v === from && Date.now() < end) {
    await page.waitForTimeout(100);
    v = await view(page);
  }
  return v;
}

async function click(page: Page, test: string): Promise<void> {
  await page.locator(`[data-test="${test}"]`).first().click();
}

/** Taps an answer of the card: a tutorial card has its answers in the sheet its chip opens (owner, 2026-12-09). */
async function answer(page: Page, id: string): Promise<void> {
  if (!(await page.locator(`[data-test="btn-${id}"]`).count())) await click(page, 'ask-chip');
  await click(page, `btn-${id}`);
}

/**
 * The next card by the down key (no Next button on cards, owner 2026-12-09). The key first shows the rest of a
 * card taller than the text box, so it is pressed until the screen changes. Returns the screen it ends on.
 */
async function nextCard(page: Page): Promise<string> {
  const from = await view(page);
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowDown');
    const v = await viewAfter(page, from, 700);
    if (v !== from) return v;
  }
  return from;
}

/** The current card as core gives it (`window.__app`), or null on another screen. */
async function cardNow(page: Page): Promise<any> {
  return page.evaluate(() => {
    const s = (window as any).__app.journey?.screen();
    return s?.kind === 'card' ? s.card : null;
  });
}

/**
 * A one-finger drag by touch (the browser's own touch events, like a thumb), for the swipe tests.
 * The text box scrolls with it; headless Chrome does not snap after these events, so the card
 * column settles by itself once the box is still (`ui/flow.ts`).
 */
async function swipe(page: Page, from: [number, number], to: [number, number]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: string, p?: [number, number]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p[0], y: p[1] }] : [] });
  await send('touchStart', from);
  for (let i = 1; i <= 8; i++) await send('touchMove', [from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8]);
  await send('touchEnd');
  await cdp.detach();
  await page.waitForTimeout(150);
}

/** Plays the profile journey (a diagnosis on the profile's test bike) to its end and says where it ended. */
async function walk(page: Page, p: any, j: any, shotDir: string): Promise<{ ending: string; error?: string }> {
  let n = 0;
  const shot = async (name: string) => page.screenshot({ path: join(shotDir, `${String(++n).padStart(2, '0')}-${name.replace(/[^a-z0-9-]+/gi, '_')}.png`) });
  await click(page, 'door-diagnosis');
  await click(page, `diagnosis-${j.start.diagnosis}`);
  await shot('pick');
  await click(page, `pick-${p.id}`);
  let lastCard = '';
  for (let guard = 0; guard < 200; guard++) {
    const v = await view(page);
    const [, kind, id] = v.split(':');
    await shot(`${kind}${id ? `-${id}` : ''}`);
    if (kind === 'intro') {
      await click(page, 'intro-start');
    } else if (kind === 'keep') {
      await click(page, 'keep-skip');
    } else if (kind === 'question') {
      const ans = p.answers?.[id];
      if (ans === undefined) return { ending: 'incomplete profile', error: `question ${id}` };
      await click(page, `answer-${ans}`);
    } else if (kind === 'position') {
      await click(page, `pos-${j.params?.pos}`);
    } else if (kind === 'choice') {
      await click(page, `choice-${Object.values<any>(j.choices ?? {})[0]}`);
    } else if (kind === 'tools') {
      // The tools screen (owner, 2026-12-08): needed tools are plain tiles that cannot be ticked, helpful ones can;
      // the i in a tile's corner opens what the tool is.
      const needed = await page.locator('[data-test^="need-"]').count();
      if (!needed) return { ending: 'tools', error: 'the tools screen shows no needed tool tile (data-test need-<id>)' };
      if (await page.locator('[data-test^="need-"][role="checkbox"]').count()) return { ending: 'tools', error: 'a needed tool can be ticked' };
      const info = page.locator('[data-test^="info-"]').first();
      if (!(await info.count())) return { ending: 'tools', error: 'a tool tile has no i button (data-test info-<id>)' };
      await info.click();
      if (!(await page.locator('[data-test="tool-info"]').count())) return { ending: 'tools', error: 'the i button opens no sheet (data-test tool-info)' };
      await shot('tools-info');
      await click(page, 'tool-info-close');
      if (await page.locator('[data-test="tool-info"]').count()) return { ending: 'tools', error: 'the tool sheet did not close' };
      for (const el of await page.locator('[data-test^="tool-"]').all()) {
        const tool = (await el.getAttribute('data-test'))!.slice(5);
        const on = (await el.getAttribute('aria-checked')) === 'true';
        if (on !== (p.tools ?? []).includes(tool)) await el.click();
      }
      await shot('tools-ticked');
      // Every Next in a flow has one look (owner, 2026-12-08).
      if (!(await page.locator('[data-test="tools-ok"].next').count())) return { ending: 'tools', error: 'Next on the tools screen is not the flow\'s Next' };
      await click(page, 'tools-ok');
    } else if (kind === 'card') {
      lastCard = id;
      const flow = await page.locator('article.step').getAttribute('data-flow');
      const sees = flow === 'tutorial' ? j.tutorial_sees ?? {} : j.sees ?? {};
      const want = sees[id];
      if ((await cardNow(page))?.chosen === undefined && want !== undefined) {
        await answer(page, want);
        await shot(`card-${id}-tapped`);
        // An exit, or a tap that moved on by itself (an inspection without a default).
        if ((await view(page)) !== v) continue;
      }
      if (!(await cardNow(page))?.nextEnabled) return { ending: 'incomplete profile', error: `blocked at ${id}` };
      if ((await nextCard(page)) === v) return { ending: `stuck at ${id}`, error: 'the down key did not go on to the next screen' };
    } else if (kind === 'exit') {
      const exitKind = await page.locator('h1.h2q').textContent();
      const kindId = ({ 'Do not ride': 'unsafe', 'Not supported yet': 'not_covered', 'Not needed': 'not_needed', 'A shop has to do this': 'shop_only' } as any)[exitKind ?? ''];
      return { ending: kindId === 'not_needed' ? `not needed at ${lastCard}` : lastCard ? `exit (${kindId}) at ${lastCard}` : `${kindId} before the first step` };
    } else if (kind === 'job') {
      await click(page, j.job_choice === 'diy' ? 'diy' : 'shop');
    } else {
      return { ending: `unexpected screen ${v}` };
    }
  }
  return { ending: 'too many screens' };
}

/** The built app opens on a phone, loads bundle.json, shows the home screen, and logs no error. */
async function startUp(browser: import('playwright').Browser): Promise<Result> {
  const id = 'start-up';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const dir = join(SHOTS, 'portrait', 'start-up');
  mkdirSync(dir, { recursive: true });
  try {
    const bundleResponse = page.waitForResponse((r) => r.url().split('?')[0].endsWith('/bundle.json'), { timeout: 15000 });
    await page.goto(URL);
    const res = await bundleResponse;
    if (!res.ok()) errors.push(`bundle.json answered ${res.status()}`);
    await page.waitForFunction(() => !!(window as any).__app, null, { timeout: 15000 });
    await page.screenshot({ path: join(dir, '00-notice.png') });
    await click(page, 'notice-ok');
    if ((await view(page)) !== 'home') errors.push(`the first screen is not home (${await view(page)})`);
    await page.screenshot({ path: join(dir, '01-home.png') });
    // The Notes tab says which build this is (owner, 2026-12-09): commit, "+" for changes not committed, date.
    await page.locator('.tabbar [data-tab="notes"]').click();
    const version = (await page.locator('[data-test="app-version"]').innerText()).trim();
    if (!/^Version [0-9a-f]{7,}\+? · \d{4}-\d\d-\d\d$/.test(version)) errors.push(`the Notes tab does not show the build's version (${version})`);
    await page.screenshot({ path: join(dir, '02-notes.png') });
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: [String(e?.message ?? e).split('\n')[0], ...errors].join('; ') };
  } finally {
    await ctx.close();
  }
}

/** Menu, swipe up for the next step, back by the screen edge and by the browser, and the assistant button. */
async function navigation(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/navigation';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const dir = join(SHOTS, 'portrait', 'navigation');
  mkdirSync(dir, { recursive: true });
  try {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL);
    await click(page, 'notice-ok');
    await page.addStyleTag({ content: '.toast { display: none !important; }' });
    const expect = (ok: boolean, what: string) => ok || errors.push(what);
    const shot = (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });

    // Care, the first tab (owner, 2026-12-08): a heart with a pulse that beats while Care is open (not with reduced motion).
    const careTab = page.locator('.tabbar button[aria-current="page"]');
    expect((await careTab.textContent())?.trim() === 'Care', `the first tab is not Care (${await careTab.textContent()})`);
    const beat = () => page.evaluate(() => getComputedStyle(document.querySelector('.tabbar button[aria-current="page"] svg')!).animationName);
    expect(await beat() === 'none', 'the heart beats with reduced motion');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    expect(await beat() !== 'none', 'the heart on the Care tab does not beat');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    // Home: the to-do list, then three door rows, each in its kind's colour, each leading to its own list.
    const doors = await page.evaluate(() => [...document.querySelectorAll('.door')].map((d) => (d as HTMLElement).dataset.kind).join(','));
    expect(doors === 'routine,diagnosis,tutorial', `the doors on Care are not check, symptoms, guides (${doors})`);
    expect(await page.locator('[data-test^="diagnosis-"], [data-test^="tutorial-"], [data-test="routine"]').count() === 0, 'Care shows the flows themselves, not the doors to them');
    const todoFirst = await page.evaluate(() => {
      const t = document.querySelector('[data-test="todo-block"]'), d = document.querySelector('.door');
      return !t || !!(t.compareDocumentPosition(d!) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(todoFirst, 'the to-do list is not above the doors');
    await shot('01-menu');
    // Door 1: the routine check keeps its name; its entry reads "Quick check" (owner, 2026-12-08).
    await click(page, 'door-routine');
    // (a door that opens nothing stops the test here: every step below needs the door's list)
    if (await view(page) !== 'door:routine') throw new Error(`the check's door does not open its list (${await view(page)}); ${errors.join('; ')}`);
    expect((await page.locator('[data-test="kind-chip"]').textContent())?.trim() === 'Routine check', 'the check\'s list is not marked "Routine check"');
    expect((await page.locator('[data-test="routine"] b').textContent())?.trim() === 'Quick check', 'the routine check\'s entry is not "Quick check"');
    await shot('01b-door-routine');
    await click(page, 'back');
    expect(await view(page) === 'home', `Back on a door's list does not go home (${await view(page)})`);
    await click(page, 'door-tutorial');
    expect(await page.locator('[data-test^="tutorial-"]').count() > 0, 'the guides\' door lists no guide');
    await click(page, 'back');
    await click(page, 'door-diagnosis');
    expect(await page.locator('[data-test^="diagnosis-"]').count() > 0, 'the symptoms\' door lists no symptom');
    await shot('01c-door-diagnosis');
    // Which bike is it: every garage bike with its picture; Back returns to the door's list.
    await click(page, 'diagnosis-gears-shift-badly');
    const pics = await page.evaluate(() => [...document.querySelectorAll('[data-test^="pick-"]:not([data-test="pick-unknown"])')].map((b) => !!b.querySelector('img.thumb')));
    expect(pics.length > 0 && pics.every(Boolean), `not every bike on "Which bike is it?" has a picture (${pics})`);
    await shot('01d-pick');
    await click(page, 'back');
    expect(await view(page) === 'door:diagnosis', `Back on "Which bike is it?" does not return to the door's list (${await view(page)})`);
    await click(page, 'back');
    // Care is the app's own colour (owner, 2026-12-08): its buttons are tinted, never a solid fill, with the label in Care.
    const care = (sel: string) => page.evaluate((sel) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return `${sel} missing`;
      const probe = document.createElement('i');
      probe.style.color = 'var(--care)';
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      const s = getComputedStyle(el);
      return s.color === c && (el.matches('.tabbar *') || (s.backgroundImage.includes('gradient') && s.backgroundColor !== c)) ? '' : `${sel}: ${s.color} on ${s.backgroundColor} ${s.backgroundImage} (Care ${c})`;
    }, sel);
    for (const sel of ['[data-test="assistant"]', '.tabbar button[aria-current="page"]']) {
      const bad = await care(sel);
      expect(!bad, `not a tinted button in the Care colour: ${bad}`);
    }

    // The assistant button: drag it to the left edge; it stays there on every screen.
    const fab = page.locator('[data-test="assistant"]');
    // It may still slide to its place (switching motion on above lets its transition run): grab it where it rests.
    await page.waitForFunction(() => !document.querySelector('[data-test="assistant"]')?.getAnimations().length);
    const c0 = (await fab.boundingBox())!;
    await page.mouse.move(c0.x + c0.width / 2, c0.y + c0.height / 2);
    await page.mouse.down();
    await page.mouse.move(60, 300, { steps: 6 });
    await page.mouse.move(20, 300, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect((await fab.getAttribute('data-side')) === 'left', 'the assistant button did not stick to the left edge');
    expect(await page.locator('.modal').count() === 0, 'dragging the assistant button opened it');
    await shot('02-assistant-left');
    await page.evaluate(() => ((window as any).__fab = document.querySelector('.assist')));
    await page.locator('.tabbar button', { hasText: 'Garage' }).click();
    expect((await fab.getAttribute('data-side')) === 'left', 'the assistant button moved to another side on the garage screen');
    // One element on every screen, so it does not slide in from its default place on a new screen.
    expect(await page.evaluate(() => document.querySelector('.assist') === (window as any).__fab), 'a new screen made a new assistant button');
    const addBike = await care('[data-test="add-bike"]');
    expect(!addBike, `not a tinted button in the Care colour: ${addBike}`);

    // A card: the text box is a column of cards (ui/flow.ts). Swipe up for the next step; the 3D view does not count.
    await page.locator('.tabbar button', { hasText: 'Care' }).click();
    await click(page, 'door-diagnosis');
    await click(page, 'diagnosis-gears-shift-badly');
    await click(page, 'pick-road-bike-stand');
    // Every flow opens with its intro (owner, 2026-12-07), in the flow's colour.
    expect((await view(page)).startsWith('journey:intro'), `no intro after choosing the bike (${await view(page)})`);
    expect(await page.evaluate(() => document.documentElement.dataset.kind) === 'diagnosis', 'the intro does not carry its kind');
    await shot('03b-intro');
    await click(page, 'intro-start');
    expect((await view(page)).startsWith('journey:card'), `no card after the intro (${await view(page)})`);
    const first = await view(page);
    const slots = () => page.evaluate(() => [...document.querySelectorAll('.guide > .slot')].map((s) => s.className.replace('slot ', '').replace(' lit', '')).join(','));
    // Above the first card only the intro's heading, as Back leads there.
    const above = () => page.evaluate(() => document.querySelector('.guide > .slot.prev')?.getAttribute('data-key') ?? '');
    expect((await above()).startsWith('screen:intro'), `the first card has a card above it (${await above()})`);
    // The card screen (owner, 2026-12-07): the flow's colour, no floating assistant button (Help has it), Help with
    // the card's why and how, the assistant and feedback. Moving is by swiping only (owner, 2026-12-09): no Next or
    // Back button, and the mouse's pager is hidden on touch.
    expect(await page.evaluate(() => document.documentElement.dataset.kind) === 'diagnosis', 'the card screen does not carry its kind');
    expect(!(await page.locator('[data-test="assistant"]').isVisible()), 'the floating assistant button shows on a card');
    expect(await page.locator('[data-test="next"], [data-test="back"]').count() === 0, 'a Next or Back button on a card');
    expect(!(await page.locator('[data-test="pg-next"]').isVisible()) && !(await page.locator('[data-test="pg-prev"]').isVisible()), 'the mouse\'s pager shows on a phone');
    // A card waiting for an answer teaches no swipe: its next card is locked.
    expect(!(await page.locator('[data-test="teach"]').isVisible()), 'the swipe hint shows on a card that waits for its answer');
    // The card starts with a row: the flow's symbol and the count in its colour, Help as a bare "?" at its right end
    // (owner, 2026-12-09). On the 3D view only Close at the top and Full screen at the bottom right.
    const head = await page.evaluate(() => {
      const row = document.querySelector('.guide > .slot.cur .cardhead');
      const count = row?.querySelector<HTMLElement>('.count');
      const help = row?.querySelector<HTMLElement>('[data-test="help"]');
      if (!row || !count || !help) return 'no head row with the count and Help in the card';
      if (row.lastElementChild !== help || (help.textContent ?? '').trim()) return 'Help is not a bare "?" at the end of the row';
      if (!count.querySelector('svg') || !/1 of \d+$/.test(count.textContent ?? '')) return `the count is not the symbol and "1 of n" (${count.textContent})`;
      const probe = document.createElement('i');
      probe.style.color = 'var(--kind)';
      document.body.append(probe);
      const kind = getComputedStyle(probe).color;
      probe.remove();
      return getComputedStyle(count).color === kind ? '' : `the count is not in the kind's colour (${getComputedStyle(count).color}, kind ${kind})`;
    });
    expect(!head, head);
    const on3d = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.cardstage button')]
      .filter((b) => b.getClientRects().length).map((b) => b.dataset.test).sort().join(','));
    expect(on3d === 'close,explore', `the 3D view's buttons are not Close and Full screen (${on3d})`);
    // Full screen sits on Close's line at the top right and takes its own taps; no line between the 3D view and the
    // text (owner, 2026-12-09).
    const chrome = await page.evaluate(() => {
      const c = document.querySelector<HTMLElement>('.cardstage [data-test="close"]')!.getBoundingClientRect();
      const f = document.querySelector<HTMLElement>('.cardstage [data-test="explore"]')!;
      const r = f.getBoundingClientRect();
      if (Math.abs(r.top - c.top) > 2 || innerWidth - r.right > 24) return `Full screen is not at the top right on Close's line (top ${Math.round(r.top)} vs ${Math.round(c.top)}, ${Math.round(innerWidth - r.right)} px from the right)`;
      if (!f.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))) return 'something covers Full screen';
      const lines = [...document.querySelectorAll<HTMLElement>('.guide, .guide > .slot')].filter((e) => getComputedStyle(e).borderTopStyle !== 'none');
      return lines.length ? `a line between the 3D view and the text (${lines.map((e) => e.className).join(', ')})` : '';
    });
    expect(!chrome, chrome);
    expect(await page.locator('.cardstage .kchip').count() === 0, 'the kind chip is still on the 3D view');
    await click(page, 'help');
    for (const t of ['help-why', 'help-how', 'help-ask', 'help-feedback']) expect(await page.locator(`.modal [data-test="${t}"]`).count() === 1, `the help sheet has no ${t}`);
    await shot('03-help-sheet');
    await click(page, 'help-close');
    expect(await page.locator('.modal').count() === 0, 'the help sheet did not close');
    // Close asks first.
    await click(page, 'close');
    expect(await page.locator('.modal [data-test="confirm-cancel"]').count() === 1, 'closing a flow does not ask first');
    await click(page, 'confirm-cancel');
    expect(await view(page) === first, `cancelling the close left the card (${await view(page)})`);
    // (no named functions inside page.evaluate: tsx would wrap them in a helper the page does not have)
    // A good answer moves on by itself (at once with reduced motion). With motion (owner, 2026-12-08) the whole
    // screen darkens, a check springs in and flies into the answered check's segment of the progress bar, and the
    // next card comes once it has landed, timed like the design board (about 1.7 s).
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('[data-test^="btn-"]').first().click();
    const moment = await page.evaluate(() => {
      const ok = document.querySelector('[data-test="answer-ok"]');
      if (!ok) return 'no moment after a good answer';
      // like the design board R2OkCollect (owner, 2026-12-09): the screen goes as dark as the board's scrim, and the
      // tapped answer dips as it is pressed (the board's `sp`, the tiny ripple)
      const wash = ok.getAnimations().find((a) => (a as CSSAnimation).animationName === 'okwash');
      if (!wash) return 'the dark has no animation';
      const at = wash.currentTime;
      wash.currentTime = 700;
      const dark = getComputedStyle(ok).backgroundColor;
      wash.currentTime = at;
      if (dark !== 'rgba(6, 8, 10, 0.8)') return `the screen goes to ${dark}, not the board's rgba(6, 8, 10, 0.8)`;
      const pressed = document.querySelector('.q .opt[aria-pressed="true"]');
      if (!pressed || getComputedStyle(pressed).animationName !== 'okpress') return `the tapped answer has no press dip (${pressed ? getComputedStyle(pressed).animationName : 'no tapped answer'})`;
      const w = ok.getBoundingClientRect();
      if (w.left > 1 || w.top > 1 || w.right < innerWidth - 1 || w.bottom < innerHeight - 1) return `the dark does not cover the screen (${w.left}, ${w.top} to ${w.right}, ${w.bottom})`;
      for (let e = ok.parentElement; e && e !== document.body; e = e.parentElement) {
        if (getComputedStyle(e).overflow !== 'visible') return `the flying check is clipped by ${e.tagName}.${e.className}`;
      }
      // The bar stays bright above the dark while the check flies into it (R2OkCollect; coordinator, 2026-12-09).
      const [zWash, zBar, zFly] = ['.okwash', '.cardside .progress', '.okfly'].map((s) => {
        const e = document.querySelector(s);
        return e ? Number(getComputedStyle(e).zIndex) || 0 : -1;
      });
      if (!document.querySelector('.okfly .okmark')) return 'no flying check above the dark';
      if (!(zBar > zWash && zFly > zBar)) return `the progress bar is not between the dark and the check (z ${zWash}, ${zBar}, ${zFly})`;
      return '';
    });
    expect(!moment, moment);
    await page.waitForTimeout(1100);
    const flying = await view(page);
    expect(flying === first && (await page.locator('[data-test="answer-ok"]').count()) === 1, `the next card came before the check landed (${flying} at 1.1 s)`);
    const lands = await page.evaluate(() => {
      document.getAnimations().forEach((a) => a.finish());
      const m = document.querySelector('.okfly .okmark')?.getBoundingClientRect();
      const seg = document.querySelector('.cardside .progress.segs b.now')?.getBoundingClientRect();
      if (!m || !seg) return 'no check or no segment';
      const dx = (m.left + m.right) / 2 - (seg.left + seg.right) / 2, dy = (m.top + m.bottom) / 2 - (seg.top + seg.bottom) / 2;
      return Math.hypot(dx, dy) < 6 ? '' : `the check ends ${Math.round(dx)}, ${Math.round(dy)} px away from its segment`;
    });
    expect(!lands, lands);
    const second = await viewAfter(page, first);
    await page.waitForTimeout(800); // the column's smooth scroll comes to rest
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(second !== first && second.startsWith('journey:card'), `a good answer did not move on (${second})`);
    // Back (here the up key) returns to it with the answer undone (owner, 2026-12-08), so it waits for its answer again.
    const answer = async (from: string) => {
      await page.locator('[data-test^="btn-"]').first().click();
      return viewAfter(page, from);
    };
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press('ArrowUp');
    expect(await viewAfter(page, second) === first, `the up key did not return to the answered card (${await view(page)})`);
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'Back did not undo the answer of the card it returned to');
    expect(await answer(first) === second, `answering again did not move on (${await view(page)})`);
    expect((await slots()).startsWith('prev,cur'), `the previous card is not drawn above (${await slots()})`);
    expect(await page.locator('.guide > .slot.prev [data-test]').count() === 0, 'the previous card carries test ids (taps would reach it)');
    const guide = (await page.locator('.guide').boundingBox())!;
    const mid = guide.x + guide.width / 2;
    const stage = await page.locator('.stage').boundingBox();
    if (stage) await swipe(page, [stage.x + stage.width / 2, stage.y + stage.height - 20], [stage.x + stage.width / 2, stage.y + 20]);
    await page.waitForTimeout(700);
    expect(await view(page) === second, 'a swipe on the 3D view moved the step');
    expect(await page.locator('.cardside .progress').count() === 1, 'no progress bar beside the text');
    // A card waiting for an answer: the next card shows only its top ("locked") or not at all, and a swipe up stays.
    expect(!(await slots()).split(',').includes('next'), `the next card is open before the answer (${await slots()})`);
    await swipe(page, [mid, guide.y + guide.height - 30], [mid, guide.y + 20]);
    await page.waitForTimeout(900);
    expect(await view(page) === second, `a swipe up went on before the answer (${await view(page)})`);
    // The 3D view shows the neighbour card as soon as letting go would land there, before the step moves: drag
    // down past half way and hold, back again, then past half way and let go. (In a diagnosis only the previous
    // card is a card a drag can land on: the next one opens after a problem answer, and it is the end.)
    const stageCard = () => page.evaluate(() => (window as any).__app.stage.view?.id as string | undefined);
    const curCard = await stageCard();
    const prevCard = await page.evaluate(() => document.querySelector<HTMLElement>('.guide > .slot.prev')?.dataset.key?.replace(/^card:/, ''));
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: mid, y }] });
    let finger = guide.y + 20;
    const dragTo = async (y: number) => {
      const y0 = finger;
      for (let i = 1; i <= 8; i++) await touch('touchMove', y0 + ((y - y0) * i) / 8);
      finger = y;
      await page.waitForTimeout(400);
    };
    await touch('touchStart', finger);
    await dragTo(guide.y + guide.height * 0.7);
    expect(await stageCard() === prevCard, `past half way, the 3D view does not show the previous card (${await stageCard()}, want ${prevCard})`);
    expect(await view(page) === second, `the step moved before the finger let go (${await view(page)})`);
    await dragTo(guide.y + guide.height * 0.15);
    expect(await stageCard() === curCard, `back before half way, the 3D view does not show this card again (${await stageCard()})`);
    await dragTo(guide.y + guide.height - 20);
    await touch('touchEnd');
    await cdp.detach();
    expect(await viewAfter(page, second) === first, `a swipe down did not go to the previous step (${second} -> ${await view(page)})`);
    expect(await stageCard() === prevCard, `after the move the 3D view shows another card (${await stageCard()})`);
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'the swipe down did not undo the answer of the previous card');
    await shot('03-card-after-swipe');
    // Swipe down for the previous step also when the text is taller than the box.
    expect(await answer(first) === second, `answering again did not move on (${await view(page)})`);
    await page.addStyleTag({ content: '.guide { flex: none !important; height: 160px !important; }' });
    expect(await page.evaluate(() => { const g = document.querySelector('.guide')!; return g.scrollHeight > g.clientHeight; }), 'the shortened text box does not scroll');
    // the view at the top of the card (shrinking the box left it further down)
    await page.evaluate(() => { const g = document.querySelector<HTMLElement>('.guide')!; g.scrollTop = g.querySelector<HTMLElement>('.slot.cur')!.offsetTop; });
    await page.waitForTimeout(300);
    const g2 = (await page.locator('.guide').boundingBox())!;
    await swipe(page, [mid, g2.y + 20], [mid, g2.y + g2.height - 20]);
    await viewAfter(page, second);
    await page.evaluate(() => document.querySelectorAll('style').forEach((s) => s.textContent?.includes('height: 160px') && s.remove()));
    expect(await view(page) === first, `a swipe down did not go to the previous step (${second} -> ${await view(page)})`);
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'the swipe down did not undo the answer of the previous card');
    await shot('04-card-after-swipe-down');
    expect(await answer(first) === second, `answering again did not move on (${await view(page)})`);

    // Back by the left screen edge, as the arrow does.
    await swipe(page, [4, 400], [280, 410]);
    expect(await view(page) === first, `the edge swipe did not go back (${await view(page)})`);
    // Back by the browser's own back (a button, or Safari's edge swipe).
    await page.waitForTimeout(800); // the app ignores a browser back right after its own edge swipe
    await page.goBack().catch(() => undefined);
    await page.waitForTimeout(150);
    // On a card, Back undoes the tap and goes to the screen before, as the arrow does: from the first card, the intro.
    expect((await view(page)).startsWith('journey:intro'), `the browser back on the first card did not go back to the intro (${await view(page)})`);
    await click(page, 'intro-start');
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'the browser back did not undo the tap on the card');
    await swipe(page, [4, 400], [280, 410]);
    expect((await view(page)).startsWith('journey:intro'), `the edge swipe on the first card did not go back to the intro (${await view(page)})`);
    await swipe(page, [4, 400], [280, 410]);
    expect(await view(page) === 'pick:list', `the edge swipe on the intro did not leave it (${await view(page)})`);
    await swipe(page, [4, 400], [280, 410]);
    expect(await view(page) === 'door:diagnosis', `the edge swipe on the bike choice did not lead to the door's list (${await view(page)})`);
    await swipe(page, [4, 400], [280, 410]);
    expect(await view(page) === 'home', `the edge swipe on the door's list did not lead home (${await view(page)})`);
    // No edge swipe on a main tab: nothing to go back to.
    await swipe(page, [4, 400], [280, 410]);
    expect(await view(page) === 'home', 'an edge swipe on Care changed the screen');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}
/**
 * Two 3D views on one page share one renderer (stage-dev.html, player/src/dev-views.ts): each view's
 * canvas gets its own picture of its own bike, and each view's framing numbers work.
 */
async function twoViews(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/two-views';
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const dir = join(SHOTS, 'laptop', 'extras');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  try {
    await page.goto(`${URL}stage-dev.html`);
    await page.waitForFunction(() => (window as any).__views?.length === 2, null, { timeout: 15000 });
    // software WebGL is slow: give the views time to draw and the cameras to settle
    await page.waitForTimeout(4000);
    const views = await page.evaluate(() => (window as any).__views.map((s: any) => {
      const c = s.el.querySelector('canvas') as HTMLCanvasElement;
      const c2 = c.getContext('2d');
      let drawn = 0;
      if (c2 && c.width && c.height) {
        const px = c2.getImageData(0, 0, c.width, c.height).data;
        for (let i = 3; i < px.length; i += 4) if (px[i] > 0) drawn++;
      }
      return { copy: !!c2, drawn, size: c.width * c.height, picture: c2 ? c.toDataURL() : '', parts: s.framing()?.parts.length ?? 0 };
    }));
    await page.screenshot({ path: join(dir, '01-two-views.png') });
    views.forEach((v: any, i: number) => {
      expect(v.copy, `view ${i + 1}: its canvas is not a copy of the shared renderer's picture`);
      expect(v.drawn > v.size * 0.02, `view ${i + 1}: almost nothing drawn (${v.drawn} of ${v.size} pixels)`);
      expect(v.parts > 10, `view ${i + 1}: framing sees ${v.parts} parts drawn`);
    });
    expect(views[0].picture !== views[1].picture, 'both views show the same picture');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

/**
 * A link to a card in the middle of a flow (recorded in Node with the engine) opens that card, and
 * tapping on never reaches localStorage. A link made with other content warns; closing the flow loads
 * the page again without the link; `?dev` shows "Copy link", which copies the link of the screen.
 */
async function link(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/link';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'portrait', 'link');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  try {
    // The recording of a profile journey: the state at its third tutorial card that Next can leave.
    const { Content } = await import('../../core/content.js');
    const { walkProfile, worldOf } = await import('../test/helpers.js');
    const { encodeLink } = await import('../../core/link.js');
    const bundle = JSON.parse(CHECK.bundle!);
    const c = new Content(bundle);
    const p = YAML.parse(readFileSync(join(REPO, 'profiles/road-bike-stand.yaml'), 'utf8')).profile;
    let seen = 0;
    let last = '';
    let rec: any;
    let want = '';
    walkProfile(c, p, p.journeys[0], undefined, worldOf(p), (j) => {
      const s = j.screen();
      if (s.kind !== 'card' || s.card.flowKind !== 'tutorial' || s.card.id === last || !s.card.nextEnabled) return;
      last = s.card.id;
      if (!rec && ++seen === 3) {
        rec = j.recording();
        want = `journey:card:${s.card.id}`;
      }
    });
    if (!rec) throw new Error('the profile journey has no third card to link to');
    const home = URL;
    const linkTo = (hash: string) => encodeLink(home, rec, hash);
    const here = linkTo(bundle.content_hash);

    const garage = JSON.stringify({ version: 2, bikes: [{ id: 'k1', name: 'Known bike', facts: { gears: 9 }, findings: [], added: '2026-01-01', done: {} }], tools: ['hex-key'], notes: [], noticeSeen: true, textOnly: true });
    const stored = () => page.evaluate(() => localStorage.getItem('bike-app/v2'));
    const toast = () => page.locator('.toast:not([hidden])').textContent({ timeout: 4000 }).catch(() => null);
    await page.goto(home);
    await page.evaluate((g) => localStorage.setItem('bike-app/v2', g), garage);

    // 1. the link opens the same card; Next goes on and nothing is saved
    await page.goto('about:blank');
    await page.goto(here);
    await page.waitForFunction(() => !!(window as any).__app);
    expect(await view(page) === want, `the link did not open its card (${await view(page)}, wanted ${want})`);
    expect(await page.locator('[data-test="copy-link"]').count() === 0, 'Copy link shows without ?dev');
    expect(await page.evaluate(() => (window as any).__app.replay) === true, 'the app is not in replay mode');
    expect(await page.locator('.toast:not([hidden])').count() === 0, 'a link made with this content showed a warning');
    // Swiping is taught once (owner, 2026-12-09): until the first move the card says how, on a phone with a swipe.
    const teach = page.locator('[data-test="teach"]');
    expect(await teach.isVisible() && /^Swipe up for the next step$/.test(((await teach.innerText()) ?? '').trim()), `no "Swipe up for the next step" before the first move (${await teach.count() ? await teach.innerText() : 'none'})`);
    await page.screenshot({ path: join(dir, '01-card.png') });
    const after = await nextCard(page);
    expect(after !== want, 'the down key did not go on in the replayed flow');
    expect(!(await teach.isVisible()), 'the swipe hint still shows after the first move');
    expect(await stored() === garage, 'tapping on in a replayed flow changed localStorage');

    // 2. a link made with other content, pasted into the open tab (only the hash changes)
    await page.evaluate((h) => (location.hash = h), '#r=' + linkTo('other-content').split('#r=')[1]);
    const warning = await toast();
    expect(!!warning && /different content/.test(warning), `no warning for a link made with other content (${warning})`);
    expect(await view(page) === want, `the pasted link did not open its card (${await view(page)})`);
    expect(await stored() === garage, 'opening a link changed localStorage');

    // 3. closing the replayed flow (after its question) loads the page without the link
    await click(page, 'close');
    await click(page, 'confirm-ok');
    await page.waitForFunction(() => !location.hash && !!(window as any).__app);
    expect(await view(page) === 'home', `closing the flow did not end on home (${await view(page)})`);
    expect(await page.evaluate(() => (window as any).__app.replay) === false, 'the app is still in replay mode after closing');
    expect(await stored() === garage, 'closing the replayed flow changed localStorage');

    // 4. a link that cannot be read: a toast, home, still read-only
    await page.goto('about:blank');
    await page.goto(`${home}#r=not-a-link`);
    await page.waitForFunction(() => !!(window as any).__app);
    expect(await view(page) === 'home', `a broken link did not open home (${await view(page)})`);
    expect(!!(await toast()), 'a broken link showed no toast');
    expect(await stored() === garage, 'a broken link changed localStorage');

    // 5. ?dev: the query stays in the address, "Copy link" copies the link of this screen, without ?dev
    await page.goto('about:blank');
    await page.goto(`${home}?dev#r=${here.split('#r=')[1]}`);
    await page.waitForFunction(() => !!(window as any).__app);
    expect(await view(page) === want, `the link did not open its card with ?dev (${await view(page)})`);
    expect(await page.evaluate(() => location.search) === '?dev', '?dev was lost from the address');
    await click(page, 'copy-link');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied === here, `Copy link did not copy this screen's link (${copied.slice(0, 80)})`);
    expect(await stored() === garage, '?dev with a link changed localStorage');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}
/**
 * A tutorial card with problem answers, on a laptop with a mouse (owner, 2026-12-09): the pager at the bottom right
 * with tooltips that name the keys, "Scroll for the next step" until the first move, no "Needs:" line, one chip that
 * opens the answers in a sheet, a picked answer's fix in place of the step text (its solution loops in 3D), "None of
 * these" undoing it, and the tutorial's one progress bar that glides (the same bar from card to card).
 */
/**
 * Opens, by a link, the profile journey's first tutorial card with problem answers, none picked yet (a tutorial
 * never waits for a tap, so the next card is always one move away). Returns the card's view name.
 */
async function openTutorialCard(page: Page): Promise<string> {
  const { Content } = await import('../../core/content.js');
  const { walkProfile, worldOf } = await import('../test/helpers.js');
  const { encodeLink } = await import('../../core/link.js');
  const bundle = JSON.parse(CHECK.bundle!);
  const c = new Content(bundle);
  const p = YAML.parse(readFileSync(join(REPO, 'profiles/road-bike-stand.yaml'), 'utf8')).profile;
  let rec: any;
  let want = '';
  walkProfile(c, p, p.journeys[0], (j) => {
    const s = j.screen();
    if (rec || s.kind !== 'card' || s.card.flowKind !== 'tutorial' || !s.card.buttons.length || s.card.chosen !== undefined) return;
    rec = j.recording();
    want = `journey:card:${s.card.id}`;
  }, worldOf(p));
  if (!rec) throw new Error('the profile journey has no tutorial card with problem answers');
  await page.goto(URL);
  await page.evaluate(() => localStorage.setItem('bike-app/v2', JSON.stringify({ version: 2, bikes: [], tools: [], notes: [], noticeSeen: true, textOnly: false })));
  await page.goto('about:blank');
  await page.goto(encodeLink(URL, rec, bundle.content_hash));
  await page.waitForFunction(() => !!(window as any).__app);
  return want;
}

/**
 * A card's 3D view (owner, 2026-12-09): it turns in place before full screen, and the next card flies from where
 * the user left the camera to its own view. Full screen covers the whole screen and has the help ("drag to turn")
 * and Focus / Bike, Focus on; the help is not on the card. Closing full screen flies back to the card's view.
 */
async function fullScreen(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/full-screen';
  const W = 390;
  const H = 844;
  const ctx = await browser.newContext({ viewport: { width: W, height: H } });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'phone', 'full-screen');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  // how far the camera is from where the card's view puts it (bike units)
  const offView = () => page.evaluate(() => {
    const s = (window as any).__app.stage;
    const d = s.v.camDest(s.v.camVp ?? s.cardView).p;
    return s.v.camera.position.distanceTo(d) as number;
  });
  const camAt = () => page.evaluate(() => (window as any).__app.stage.v.camera.position.toArray() as number[]);
  const settled = (what: string) => page.waitForFunction(() => {
    const s = (window as any).__app.stage;
    const d = s.v.camDest(s.v.camVp ?? s.cardView).p;
    return s.v.camera.position.distanceTo(d) < 0.01;
  }, null, { timeout: 20000 }).then(() => true, () => errors.push(what));
  try {
    const want = await openTutorialCard(page);
    await page.waitForFunction(() => !!(window as any).__app.stage.v?.model, null, { timeout: 20000 });
    await settled('the camera never came to rest on the card\'s view');
    const help = page.locator('.stage3d .pcard');
    expect(!(await help.isVisible()), 'the 3D help ("drag to turn") shows on the card, outside full screen');

    // Turn the view on the card: the camera stays where the user leaves it.
    const box = (await page.locator('.cardstage').boundingBox())!;
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(x + 14 * i, y + 3 * i);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    const turned = await offView();
    expect(turned > 0.2, `the 3D view does not turn before full screen (the camera is ${turned.toFixed(3)} from the card's view)`);
    const p = await camAt();
    await page.waitForTimeout(800);
    const p2 = await camAt();
    expect(Math.hypot(p[0] - p2[0], p[1] - p2[1], p[2] - p2[2]) < 0.01, 'the turned view springs back by itself');
    await page.screenshot({ path: join(dir, '01-turned.png') });

    // The next card flies from there to its own view.
    await page.keyboard.press('PageDown');
    const next = await viewAfter(page, want);
    expect(next !== want, 'Page Down did not go on to the next card');
    const from = await page.evaluate(() => (window as any).__app.stage.v.tw?.p0?.toArray() as number[] | undefined);
    expect(!!from && Math.hypot(from[0] - p[0], from[1] - p[1], from[2] - p[2]) < 0.05, `the next card's flight does not start where the user left the camera (${from?.map((n) => n.toFixed(2))} vs ${p.map((n) => n.toFixed(2))})`);
    await settled('the camera did not fly to the next card\'s view');

    // Full screen covers the whole screen; the help and Focus / Bike show there, Focus on.
    await click(page, 'explore');
    await page.waitForTimeout(400);
    const cover = await page.evaluate(([w, hgt]) => {
      const st = document.querySelector<HTMLElement>('.stage3d')!.getBoundingClientRect();
      const corner = document.elementFromPoint(20, 20);
      if (Math.round(st.left) !== 0 || Math.round(st.top) !== 0 || Math.round(st.width) !== w || Math.round(st.height) !== hgt) return `full screen is ${Math.round(st.width)}x${Math.round(st.height)} at ${Math.round(st.left)},${Math.round(st.top)}, not the whole ${w}x${hgt} screen`;
      if (!corner?.closest('.stage3d')) return `full screen does not cover the card's buttons (top left is ${corner?.className})`;
      return '';
    }, [W, H]);
    expect(!cover, cover);
    expect(await help.isVisible(), 'no 3D help in full screen');
    const hh = (await help.boundingBox())?.height ?? 0;
    expect(hh > 0 && hh <= 48, `the 3D help is not small (${Math.round(hh)} px high)`);
    const seg = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.stage3d .seg button')].map((b) => `${b.textContent?.trim()}:${b.getAttribute('aria-pressed')}`).join(','));
    expect(seg === 'Focus:true,Bike:false', `full screen does not offer Focus (on) and Bike (${seg})`);
    await page.screenshot({ path: join(dir, '02-full.png') });

    // Turned in full screen, then closed: back to the card's view.
    await page.mouse.move(W / 2, H / 2);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) await page.mouse.move(W / 2 - 14 * i, H / 2);
    await page.mouse.up();
    await page.waitForTimeout(800);
    expect(await offView() > 0.2, 'the 3D view does not turn in full screen');
    await click(page, 'explore-close');
    await settled('closing full screen did not bring the camera back to the card\'s view');
    await page.screenshot({ path: join(dir, '03-closed.png') });
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

async function tutorial(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/tutorial';
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 720 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'laptop', 'tutorial');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  try {
    const want = await openTutorialCard(page);
    expect(await view(page) === want, `the link did not open its card (${await view(page)}, wanted ${want})`);
    const card = await cardNow(page);
    const cur = page.locator('.guide > .slot.cur');

    // With a mouse: the hint says scroll, the pager shows at the bottom right of the text, its tooltips name the keys.
    const teach = page.locator('[data-test="teach"]');
    expect(await teach.isVisible() && ((await teach.innerText()) ?? '').trim() === 'Scroll for the next step', `no "Scroll for the next step" before the first move (${await teach.count() ? await teach.innerText() : 'none'})`);
    const pager = await page.evaluate(() => {
      const [n, pr, side] = ['[data-test="pg-next"]', '[data-test="pg-prev"]', '.cardside'].map((s) => document.querySelector(s)?.getBoundingClientRect());
      if (!n || !pr || !side || !n.width || !pr.width) return 'no pager with a mouse';
      if (n.right < side.right - 80 || n.bottom < side.bottom - 120 || pr.bottom > n.top) return `the pager is not at the bottom right of the text (${Math.round(n.right)}, ${Math.round(n.bottom)} in ${Math.round(side.right)}, ${Math.round(side.bottom)})`;
      return '';
    });
    expect(!pager, pager);
    await page.hover('[data-test="pg-next"]');
    await page.waitForTimeout(300);
    const tips = await page.evaluate(() => ['pg-prev', 'pg-next'].map((t) => {
      const tip = document.querySelector<HTMLElement>(`[data-test="${t}"] .tip`);
      return `${tip?.innerText.replace(/\s+/g, ' ').trim()}|${tip ? getComputedStyle(tip).opacity : ''}`;
    }));
    expect(/↑/.test(tips[0]) && /↓/.test(tips[1]) && /Space/.test(tips[1]) && tips[1].endsWith('|1'), `the pager's tooltips do not name the keys or do not show on hover (${tips.join('; ')})`);

    // No "Needs:" line; the answers wait behind one chip with the card's short question.
    expect(await cur.locator('.needs').count() === 0, 'the card still has its "Needs:" line');
    expect(await cur.locator('[data-test^="btn-"]').count() === 0, 'the answers are in the card');
    const chip = cur.locator('[data-test="ask-chip"]');
    expect((await chip.innerText()).trim() === card.question, `the chip does not ask the card's question (${await chip.innerText()}, want ${card.question})`);
    await page.screenshot({ path: join(dir, '01-card.png') });
    await chip.click();
    const sheet = page.locator('.modal [role="dialog"]');
    expect(await sheet.locator('[data-test^="btn-"]').count() === card.buttons.length && await sheet.locator('[data-test="answer-clear"]').count() === 1, 'the sheet does not hold every answer and "None of these"');
    await page.screenshot({ path: join(dir, '02-sheet.png') });
    const pick = card.buttons[0];
    // a solution plays once the bike is drawn (software WebGL here takes a few seconds)
    await page.waitForFunction(() => !!(window as any).__app.stage.v?.model, null, { timeout: 20000 });
    await sheet.locator(`[data-test="btn-${pick.id}"]`).click();
    const picked = await cardNow(page);
    expect(await page.locator('.modal').count() === 0, 'picking an answer did not close the sheet');
    const text = await cur.innerText();
    expect(text.includes(picked.chosenText) && !text.includes(card.text), 'the fix does not replace the step text');
    expect((await chip.innerText()).trim() === pick.label, `the chip does not show the picked answer (${await chip.innerText()})`);
    expect(await page.evaluate(() => !!(window as any).__app.stage.sol), 'the picked answer\'s solution does not play in 3D');
    await page.screenshot({ path: join(dir, '03-fixing.png') });
    await chip.click();
    await page.locator('.modal [data-test="answer-clear"]').click();
    expect((await cardNow(page)).chosen === undefined && (await cur.innerText()).includes(card.text), '"None of these" did not bring the step text back');

    // The pager moves; the hint is gone after the first move; the tutorial's bar is the same bar, at its new value.
    await page.evaluate(() => ((window as any).__bar = document.querySelector('.cardside .progress i')));
    const h0 = await page.evaluate(() => (document.querySelector('.cardside .progress i') as HTMLElement).style.height);
    await click(page, 'pg-next');
    const next = await viewAfter(page, want);
    expect(next !== want, 'the pager\'s ⌄ did not go on');
    expect(!(await teach.isVisible()), 'the hint still shows after the first move');
    const bar = await page.evaluate(() => {
      const i = document.querySelector<HTMLElement>('.cardside .progress i');
      return i === (window as any).__bar ? i!.style.height : 'a new bar';
    });
    expect(bar !== 'a new bar' && bar !== h0, `the tutorial's bar does not glide: ${bar} (was ${h0})`);
    await click(page, 'pg-prev');
    expect(await viewAfter(page, next) === want, 'the pager\'s ⌃ did not go back');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

/**
 * Swiping on quickly (owner, 2026-12-09): every swipe goes one card on, however quickly it follows the last one,
 * without waiting for the column to come to rest. Played here, and like Safari on iOS as far as known: no `scrollend`
 * event, each swipe's snap lands on the card before the next swipe starts (before the column counts it as resting),
 * and the page cannot set the scroll position while a finger is down. Like Safari also three quick swipes up in a
 * row, then three down.
 */
async function quickSwipe(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/quick-swipe';
  const errors: string[] = [];
  const dir = join(SHOTS, 'portrait', 'quick-swipe');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const cases = [{ safari: false, up: 2, down: 0 }, { safari: true, up: 2, down: 0 }, { safari: true, up: 3, down: 3 }];
  for (const { safari, up, down } of cases) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    if (safari) {
      await ctx.addInitScript(() => {
        delete (Window.prototype as any).onscrollend;
        window.addEventListener('scrollend', (e) => e.stopImmediatePropagation(), true);
        // While a finger is down the page's own scroll writes are lost (iOS scrolls outside the page then).
        let fingers = 0;
        for (const ev of ['touchstart', 'touchend', 'touchcancel']) window.addEventListener(ev, (e) => { fingers = (e as TouchEvent).touches.length; }, { capture: true, passive: true });
        const top = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollTop')!;
        Object.defineProperty(Element.prototype, 'scrollTop', { ...top, set(v: number) { if (!fingers) top.set!.call(this, v); } });
        const to = Element.prototype.scrollTo;
        Element.prototype.scrollTo = function (...a: any[]) { if (!fingers) (to as any).apply(this, a); };
      });
    }
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    const like = safari ? ' (like Safari)' : '';
    try {
      const want = await openTutorialCard(page);
      expect(await view(page) === want, `the link did not open its card (${await view(page)}, wanted ${want})`);
      const n0 = (await cardNow(page)).position?.n ?? 0;
      const g = (await page.locator('.guide').boundingBox())!;
      const x = g.x + g.width / 2;
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: string, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x, y }] });
      /** Quick swipes, each as soon as the last finger lifts (before the column comes to rest). */
      const swipes = async (count: number, dirUp: boolean) => {
        for (let k = 0; k < count; k++) {
          const [y0, y1] = dirUp ? [g.y + g.height - 20, g.y + 20] : [g.y + 20, g.y + g.height - 20];
          await touch('touchStart', y0);
          for (let i = 1; i <= 8; i++) await touch('touchMove', y0 + ((y1 - y0) * i) / 8);
          await touch('touchEnd');
          // Safari's snap lands on the nearest card (headless Chrome does not snap after these touches).
          if (safari) {
            await page.evaluate(() => {
              const gd = document.querySelector<HTMLElement>('.guide')!;
              const tops = [...gd.querySelectorAll<HTMLElement>(':scope > .slot:not(.locked)')].map((s) => s.offsetTop);
              gd.scrollTop = tops.reduce((a, b) => (Math.abs(b - gd.scrollTop) < Math.abs(a - gd.scrollTop) ? b : a));
            });
          }
        }
        await page.waitForTimeout(1200);
        return (await cardNow(page))?.position?.n ?? 0;
      };
      const n = await swipes(up, true);
      expect(n === n0 + up, `${up} quick swipes up${like} did not go on ${up} steps (step ${n0} -> ${n})`);
      await page.screenshot({ path: join(dir, `01-after-${up}-swipes${like ? '-safari' : ''}.png`) });
      if (down) {
        const m = await swipes(down, false);
        expect(m === n - down, `${down} quick swipes down${like} did not go back ${down} steps (step ${n} -> ${m})`);
      }
      await cdp.detach();
    } catch (e: any) {
      await shot_fail(page, dir);
      return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
    } finally {
      await ctx.close();
    }
  }
  return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
}

/**
 * The ends of a diagnosis and the routine check (owner, 2026-12-08 and 2026-12-09; boards R2DiagFound, R2Finding,
 * R2EndEarly): a problem answer in a diagnosis goes straight to its most likely cause, with Later; one in the routine
 * check stays with its to-do, "Continue the routine check" (recommended, the checks left; a swipe means it) and "See
 * what I found now", whose result lists what is not looked at yet and can still finish the check. No answer box has
 * "Show solution" or "Play again" (solutions play by themselves); "Choose again" stays.
 */
async function ends(browser: import('playwright').Browser): Promise<Result> {
  const id = 'extras/ends';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'portrait', 'ends');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const shot = (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });
  const outcome = (): Result => ({ id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined });
  /** Taps a button that should be there; a missing one is an error, not a 30 s wait. */
  const press = async (test: string, what: string) => {
    const n = await page.locator(`[data-test="${test}"]`).count();
    if (n) await click(page, test);
    else errors.push(what);
    return n > 0;
  };
  const textOf = async (l: import('playwright').Locator) => ((await l.count()) ? l.first().innerText() : '');
  const open = async (door: string) => {
    await page.goto('about:blank');
    await page.goto(URL);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await click(page, 'notice-ok');
    await page.addStyleTag({ content: '.toast { display: none !important; }' });
    await click(page, `door-${door.split('-')[0]}`); // Care's door row opens the list the entry is in
    await click(page, door);
    await click(page, 'pick-road-bike-stand');
    await click(page, 'intro-start');
  };
  /** Answers the current card and returns the screen after it (the same one when the answer stays). */
  const tapOn = async (ans: string) => {
    const from = await view(page);
    await answer(page, ans);
    return viewAfter(page, from, 1500);
  };
  /** The progress segments, each by its colour's role: kind (done), bad (a problem answer), line (grey), else the colour. */
  const segs = () => page.evaluate(() => {
    // no named function in here: tsx wraps those with a helper the page does not have
    const probe = document.createElement('i');
    document.body.append(probe);
    const roles = new Map(['kind', 'bad', 'line'].map((r) => {
      probe.style.background = `var(--${r})`;
      return [getComputedStyle(probe).backgroundColor, r];
    }));
    probe.remove();
    return [...document.querySelectorAll('.cardside .progress.segs b')].map((b) => roles.get(getComputedStyle(b).backgroundColor) ?? getComputedStyle(b).backgroundColor).join(',');
  });
  try {
    // A diagnosis: the derailleur is straight (good, on by itself), the chain dry: straight to the most likely cause.
    await open('diagnosis-gears-shift-badly');
    const chainCard = await tapOn('straight');
    expect(chainCard === 'journey:card:chain-condition', `the good answer did not move on to the chain (${chainCard})`);
    const found = await tapOn('dry-or-rusty');
    expect(found.startsWith('journey:job'), `the problem answer did not go straight to the end (${found})`);
    const cause = await page.evaluate(() => {
      const s = (window as any).__app.journey.screen();
      return s.kind === 'job' ? s.cause : null;
    });
    const end = await textOf(page.locator('section.screen'));
    expect(!!cause && end.includes(cause.text), `the end does not say what the answer means (${cause?.text})`);
    expect(/most likely cause/i.test(end), 'the end is not headed "most likely cause"');
    expect(!!cause && end.toLowerCase().includes(`you saw: ${cause.saw.toLowerCase()}`), `the end does not say what the user saw (${cause?.saw})`);
    await shot('01-diagnosis-cause');
    if (await press('later', 'no Later on the end')) expect(!(await view(page)).startsWith('journey'), `Later did not close the flow (${await view(page)})`);

    // The routine check: the derailleur straight, the chain dry. The answer stays with its to-do and the two ways on.
    await open('routine');
    expect(await tapOn('straight') === 'journey:card:chain-condition', `the good answer did not move on to the chain (${await view(page)})`);
    // The current check's segment stays grey; a problem answer's segment turns red and stays red (owner, 2026-12-09).
    let bar = await segs();
    expect(bar === 'kind,line,line', `the current check's segment is not grey (${bar})`);
    expect(await tapOn('dry-or-rusty') === 'journey:card:chain-condition', `the routine check's problem answer did not stay (${await view(page)})`);
    bar = await segs();
    expect(bar === 'kind,bad,line', `the problem answer's segment is not red (${bar})`);
    const cur = page.locator('.guide > .slot.cur');
    const job = await page.evaluate(() => (window as any).__app.c.jobTitle('chain-care'));
    expect((await textOf(cur.locator('[data-test="todo-lead"]'))).includes(job), `the answer does not name its to-do (${job})`);
    expect(await cur.locator('[data-test="solution"]').count() === 0, 'the answer box still has "Show solution" or "Play again"');
    expect(await cur.locator('[data-test="again"]').count() === 1, 'the answer box has no "Choose again"');
    const cont = await textOf(cur.locator('[data-test="continue"]'));
    expect(/Continue the routine check/.test(cont) && /1 check left/.test(cont) && /recommended/i.test(cont), `no "Continue the routine check, 1 check left, recommended" (${cont})`);
    expect(await cur.locator('[data-test="see-found"]').count() === 1, 'no "See what I found now"');
    await shot('02-routine-finding');
    // A swipe (here the down key) means "Continue".
    expect(await nextCard(page) === 'journey:card:shift-test-ride', `going on did not continue the routine check (${await view(page)})`);
    bar = await segs();
    expect(bar === 'kind,bad,line', `the problem answer's segment did not stay red on the next card (${bar})`);
    await page.keyboard.press('ArrowUp');
    expect(await viewAfter(page, 'journey:card:shift-test-ride') === 'journey:card:chain-condition', `the up key did not go back to the chain (${await view(page)})`);
    await tapOn('dry-or-rusty');
    // "See what I found now": what was found so far, what is not looked at yet, and the way to finish.
    if (!(await press('see-found', 'no "See what I found now" to tap'))) return outcome();
    expect((await view(page)).startsWith('journey:todo'), `"See what I found now" did not show the result (${await view(page)})`);
    const so = await textOf(page.locator('section.screen'));
    expect(/1 thing to do so far/.test(so), `the early result does not say "1 thing to do so far" (${so.slice(0, 120)})`);
    expect((await textOf(page.locator('[data-test="unchecked"]'))).includes('Test ride the gears'), 'the early result does not list the check not looked at yet');
    await shot('03-routine-so-far');
    if (!(await press('finish-check', 'no "Finish the routine check" to tap'))) return outcome();
    expect(await view(page) === 'journey:card:shift-test-ride', `"Finish the routine check" did not go on with the check left (${await view(page)})`);
    return outcome();
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

/** A crash's first line and where in this file it happened. */
function crashed(e: any): string {
  const at = String(e?.stack ?? '').split('\n').find((l) => /run\.ts:\d+/.test(l))?.match(/run\.ts:\d+/)?.[0];
  return `${String(e?.message ?? e).split('\n')[0]}${at ? ` (${at})` : ''}`;
}

async function shot_fail(page: Page, dir: string): Promise<void> {
  await page.screenshot({ path: join(dir, 'failed.png') }).catch(() => undefined);
}

/** The profile journey with the 3D view, in both orientations. */
async function journey(browser: import('playwright').Browser, expected: Map<string, string>): Promise<Result[]> {
  const jid = `${JOURNEY.profile}/${JOURNEY.id}`;
  const p = YAML.parse(readFileSync(join(REPO, 'profiles', `${JOURNEY.profile}.yaml`), 'utf8')).profile;
  const j = p.journeys.find((x: any) => x.id === JOURNEY.id);
  const results: Result[] = [];
  for (const orient of ['portrait', 'landscape'] as const) {
    const size = orient === 'portrait' ? { width: 390, height: 844 } : { width: 844, height: 390 };
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(URL);
    const dir = join(SHOTS, orient, `${p.id}__${j.id}`);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    await click(page, 'notice-ok');
    // Toasts would cover the next screens in these fast clicks.
    await page.addStyleTag({ content: '.toast { display: none !important; }' });
    await page.screenshot({ path: join(dir, '00-home.png') });
    const r = await walk(page, p, j, dir).catch((e) => ({ ending: 'crashed', error: String(e?.message ?? e).split('\n')[0] }));
    if (orient === 'portrait') {
      const exp = expected.get(`${p.id}|${j.title}`) ?? '(not in report)';
      results.push({ id: jid, ending: r.ending, expected: exp, error: r.error ?? (errors.length ? errors.join('; ') : undefined) });
    } else if (r.error || errors.length) {
      results.push({ id: `${jid} (landscape)`, ending: r.ending, expected: r.ending, error: r.error ?? errors.join('; ') });
    }
    await ctx.close();
  }
  return results;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const oi = args.indexOf('--only');
  const only = oi >= 0 ? (args[oi + 1] ?? '').split(',').filter(Boolean) : null;
  if (only && !only.length) {
    console.error('--only needs a word, e.g. --only navigation');
    process.exit(2);
  }
  const wanted = (id: string) => !only || only.some((w) => id.includes(w));
  if (!args.includes('--no-build')) {
    const b = spawnSync(process.execPath, [join(REPO, 'node_modules/vite/bin/vite.js'), 'build', '--config', 'player/vite.config.ts', '--logLevel', 'warn'], { cwd: REPO, stdio: 'inherit' });
    if (b.status) process.exit(b.status);
  }
  const server = spawn(process.execPath, [join(REPO, 'node_modules/vite/bin/vite.js'), 'preview', '--config', 'player/vite.config.ts', '--port', String(PORT), '--strictPort'], { cwd: REPO, stdio: 'ignore' });
  // Software WebGL, so the 3D stage renders in headless Chromium on any machine.
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const results: Result[] = [];
  if (!only) rmSync(SHOTS, { recursive: true, force: true });
  try {
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(URL)).ok) break;
      } catch { /* not up yet */ }
      await new Promise((r) => setTimeout(r, 200));
    }
    if (wanted('start-up')) results.push(await startUp(browser));
    if (wanted('extras/navigation')) results.push(await navigation(browser));
    if (wanted(`${JOURNEY.profile}/${JOURNEY.id}`)) results.push(...(await journey(browser, expectedEndings())));
    if (wanted('extras/two-views')) results.push(await twoViews(browser));
    if (wanted('extras/link')) results.push(await link(browser));
    if (wanted('extras/tutorial')) results.push(await tutorial(browser));
    if (wanted('extras/quick-swipe')) results.push(await quickSwipe(browser));
    if (wanted('extras/full-screen')) results.push(await fullScreen(browser));
    if (wanted('extras/ends')) results.push(await ends(browser));
  } finally {
    await browser.close();
    server.kill();
  }
  let failed = 0;
  for (const r of results) {
    const ok = r.ending === r.expected && !r.error;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.id}: ${r.ending}${ok ? '' : ` (expected: ${r.expected})${r.error ? ` error: ${r.error}` : ''}`}`);
  }
  console.log(`\n${results.length - failed} of ${results.length} browser tests pass. Screenshots in scratch/shots/e2e/.`);
  if (only) console.log(`Only the tests matching ${only.join(', ')}: run the whole set once before you commit.`);
  if (!results.length) {
    console.log('No test matched.');
    process.exit(1);
  }
  process.exit(failed ? 1 : 0);
}

main();
