// extras/navigation: tabs, doors, the assistant button, the card screen, answering, swiping and going back.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, addStyle, removeStyle, click, view, viewAfter, columnRests, standsStill, swipe, finger, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/** Menu, swipe up for the next step, back by the screen edge and by the browser, and the assistant button. */
async function navigation(browser: Browser): Promise<Result> {
  const id = 'extras/navigation';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const dir = join(SHOTS, 'portrait', 'navigation');
  mkdirSync(dir, { recursive: true });
  const errors: string[] = [];
  try {
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL);
    await click(page, 'notice-ok');
    await addStyle(page, '.toast { display: none !important; }');
    const expect = (ok: boolean, what: string) => ok || errors.push(what);
    const shot = (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });

    // Care, the first tab: a heart with a pulse that beats while Care is open (not with reduced motion).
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
    // Door 1: the routine check keeps its name; its entry reads "Quick check".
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
    // Care is the app's own colour: its buttons are tinted, never a solid fill, with the label in Care.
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
    await standsStill(page, '[data-test="assistant"]');
    const c0 = (await fab.boundingBox())!;
    await page.mouse.move(c0.x + c0.width / 2, c0.y + c0.height / 2);
    await page.mouse.down();
    await page.mouse.move(60, 300, { steps: 6 });
    const dragging = await fab.evaluate((b) => b.classList.contains('dragging'));
    await page.mouse.move(20, 300, { steps: 4 });
    await page.mouse.up();
    const left = await page.waitForFunction(() => document.querySelector<HTMLElement>('[data-test="assistant"]')?.dataset.side === 'left', undefined, { timeout: 2000 }).then(() => true, () => false);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bike-app/v2') ?? '{}').assistant?.side);
    expect(left, `the assistant button did not stick to the left edge (grabbed at ${Math.round(c0.x)}, ${Math.round(c0.y)}; drag ${dragging ? 'started' : 'not started'}; stored side ${stored}; now ${await fab.getAttribute('data-side')})`);
    expect(await page.locator('.modal').count() === 0, 'dragging the assistant button opened it');
    await shot('02-assistant-left');
    await page.evaluate(() => ((window as any).__fab = document.querySelector('.assist')));
    await page.locator('.tabbar button', { hasText: 'Garage' }).click();
    expect((await fab.getAttribute('data-side')) === 'left', 'the assistant button moved to another side on the garage screen');
    // One element on every screen, so it does not slide in from its default place on a new screen.
    expect(await page.evaluate(() => document.querySelector('.assist') === (window as any).__fab), 'a new screen made a new assistant button');
    // "Add a bike" is an outline in Care, dashed, with nothing filled.
    const addBike = await page.evaluate(() => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--care)';
      document.body.append(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      const s = getComputedStyle(document.querySelector('[data-test="add-bike"]')!);
      return s.color === c && s.borderTopStyle === 'dashed' && s.backgroundColor === 'rgba(0, 0, 0, 0)' && s.backgroundImage === 'none' ? '' : `${s.color}, border ${s.borderTopStyle}, on ${s.backgroundColor} ${s.backgroundImage}`;
    });
    expect(!addBike, `"Add a bike" is not a dashed outline in the Care colour: ${addBike}`);

    // A card: the text box is a column of cards (ui/flow.ts). Swipe up for the next step; the 3D view does not count.
    await page.locator('.tabbar button', { hasText: 'Care' }).click();
    await click(page, 'door-diagnosis');
    await click(page, 'diagnosis-gears-shift-badly');
    await click(page, 'pick-road-bike-stand');
    // Every flow opens with its intro, in the flow's colour.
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
    // The card screen: the flow's colour, no floating assistant button (Help has it), Help with
    // the card's why and how, the assistant and feedback. Moving is by swiping only: no Next or
    // Back button, and the mouse's pager is hidden on touch.
    expect(await page.evaluate(() => document.documentElement.dataset.kind) === 'diagnosis', 'the card screen does not carry its kind');
    expect(!(await page.locator('[data-test="assistant"]').isVisible()), 'the floating assistant button shows on a card');
    expect(await page.locator('[data-test="next"], [data-test="back"]').count() === 0, 'a Next or Back button on a card');
    expect(!(await page.locator('[data-test="pg-next"]').isVisible()) && !(await page.locator('[data-test="pg-prev"]').isVisible()), 'the mouse\'s pager shows on a phone');
    // A card waiting for an answer teaches no swipe: its next card is locked.
    expect(!(await page.locator('[data-test="teach"]').isVisible()), 'the swipe hint shows on a card that waits for its answer');
    // The card starts with a row: the flow's symbol and the count in its colour, Help as a bare "?" at its right end
    // On the 3D view only Close and Full screen.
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
    // text.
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
    // Close asks first: "Keep going" stays on the card ("Stop" is at the end of this test).
    await click(page, 'close');
    expect(await page.locator('.modal [data-test="confirm-cancel"]').count() === 1, 'closing a flow does not ask first');
    const asks = await page.locator('.modal [data-test="confirm-cancel"], .modal [data-test="confirm-ok"]').allTextContents();
    expect(asks.map((t) => t.trim()).join(',') === 'Keep going,Stop', `Close does not ask "Keep going" or "Stop" (${asks})`);
    await click(page, 'confirm-cancel');
    expect(await page.locator('.modal').count() === 0, '"Keep going" did not close the question');
    expect(await view(page) === first, `cancelling the close left the card (${await view(page)})`);
    // (no named functions inside page.evaluate: tsx would wrap them in a helper the page does not have)
    // A good answer moves on by itself (at once with reduced motion). With motion the whole
    // screen darkens, a check springs in and flies into the answered check's segment of the progress bar, and the
    // next card comes once it has landed, timed like the design board (about 1.7 s).
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.locator('[data-test^="btn-"]').first().click();
    const moment = await page.evaluate(() => {
      const ok = document.querySelector('[data-test="answer-ok"]');
      if (!ok) return 'no moment after a good answer';
      // like the design board R2OkCollect: the screen goes as dark as the board's scrim, and the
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
      // The bar stays bright above the dark while the check flies into it (R2OkCollect).
      const [zWash, zBar, zFly] = ['.okwash', '.cardside .progress', '.okfly'].map((s) => {
        const e = document.querySelector(s);
        return e ? Number(getComputedStyle(e).zIndex) || 0 : -1;
      });
      if (!document.querySelector('.okfly .okmark')) return 'no flying check above the dark';
      if (!(zBar > zWash && zFly > zBar)) return `the progress bar is not between the dark and the check (z ${zWash}, ${zBar}, ${zFly})`;
      return '';
    });
    expect(!moment, moment);
    // 1.1 s into the moment, timed in the page from the dark's start: the app's own timer (next card at 1.65 s)
    // cannot come in between the wait and the checks, however slow the test's round trips to the page are.
    const lands = await page.evaluate(async (first) => {
      const wash = document.querySelector('[data-test="answer-ok"]')?.getAnimations()[0];
      const t0 = Number(wash?.startTime ?? document.timeline.currentTime);
      await new Promise((r) => setTimeout(r, Math.max(0, t0 + 1100 - Number(document.timeline.currentTime))));
      const flying = document.querySelector('#root')?.getAttribute('data-view');
      if (flying !== first || !document.querySelector('[data-test="answer-ok"]')) return `the next card came before the check landed (${flying} at 1.1 s)`;
      document.getAnimations().forEach((a) => a.finish());
      const m = document.querySelector('.okfly .okmark')?.getBoundingClientRect();
      const seg = document.querySelector('.cardside .progress.segs b.now')?.getBoundingClientRect();
      if (!m || !seg) return 'no check or no segment';
      const dx = (m.left + m.right) / 2 - (seg.left + seg.right) / 2, dy = (m.top + m.bottom) / 2 - (seg.top + seg.bottom) / 2;
      return Math.hypot(dx, dy) < 6 ? '' : `the check ends ${Math.round(dx)}, ${Math.round(dy)} px away from its segment`;
    }, first);
    expect(!lands, lands);
    const second = await viewAfter(page, first);
    await columnRests(page); // the column's smooth scroll and the good answer's layers are done
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(second !== first && second.startsWith('journey:card'), `a good answer did not move on (${second})`);
    // Back (here the up key) returns to it with the answer undone, so it waits for its answer again.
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
    await page.waitForTimeout(700); // a fixed time on purpose: the step must not move within it
    expect(await view(page) === second, 'a swipe on the 3D view moved the step');
    expect(await page.locator('.cardside .progress').count() === 1, 'no progress bar beside the text');
    // A card waiting for an answer: the next card shows only its top ("locked") or not at all, and a swipe up stays.
    expect(!(await slots()).split(',').includes('next'), `the next card is open before the answer (${await slots()})`);
    await swipe(page, [mid, guide.y + guide.height - 30], [mid, guide.y + 20]);
    await page.waitForTimeout(900); // a fixed time on purpose: the step must not move within it
    expect(await view(page) === second, `a swipe up went on before the answer (${await view(page)})`);
    // The 3D view shows the neighbour card as soon as letting go would land there, before the step moves: drag
    // down past half way and hold, back again, then past half way and let go. (In a diagnosis only the previous
    // card is a card a drag can land on: the next one opens after a problem answer, and it is the end.)
    const stageCard = () => page.evaluate(() => (window as any).__app.stage.view?.id as string | undefined);
    /** The 3D view's card once it is `want`, or what it shows after 3 s. */
    const stageShows = async (want: string | undefined) => {
      await page.waitForFunction((w) => (window as any).__app.stage.view?.id === w, want, { timeout: 3000 }).catch(() => undefined);
      return stageCard();
    };
    const curCard = await stageCard();
    const prevCard = await page.evaluate(() => document.querySelector<HTMLElement>('.guide > .slot.prev')?.dataset.key?.replace(/^card:/, ''));
    const f = await finger(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) => f.touch(type, y === undefined ? undefined : [mid, y]);
    let fy = guide.y + 20;
    const dragTo = async (y: number) => {
      const y0 = fy;
      for (let i = 1; i <= 8; i++) await touch('touchMove', y0 + ((y - y0) * i) / 8);
      fy = y;
    };
    await touch('touchStart', fy);
    await dragTo(guide.y + guide.height * 0.7);
    const past = await stageShows(prevCard);
    expect(past === prevCard, `past half way, the 3D view does not show the previous card (${past}, want ${prevCard})`);
    expect(await view(page) === second, `the step moved before the finger let go (${await view(page)})`);
    await dragTo(guide.y + guide.height * 0.15);
    const back = await stageShows(curCard);
    expect(back === curCard, `back before half way, the 3D view does not show this card again (${back})`);
    await dragTo(guide.y + guide.height - 20);
    await page.waitForTimeout(100); // on purpose: the finger stops before it lifts (a moving lift flings on, ui/CLAUDE.md)
    await touch('touchEnd');
    await f.done();
    expect(await viewAfter(page, second) === first, `a swipe down did not go to the previous step (${second} -> ${await view(page)})`);
    expect(await stageCard() === prevCard, `after the move the 3D view shows another card (${await stageCard()})`);
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'the swipe down did not undo the answer of the previous card');
    await shot('03-card-after-swipe');
    // Swipe down for the previous step also when the text is taller than the box.
    expect(await answer(first) === second, `answering again did not move on (${await view(page)})`);
    await addStyle(page, '.guide { flex: none !important; height: 160px !important; }');
    expect(await page.evaluate(() => { const g = document.querySelector('.guide')!; return g.scrollHeight > g.clientHeight; }), 'the shortened text box does not scroll');
    // the view at the top of the card (shrinking the box left it further down)
    await page.evaluate(() => { const g = document.querySelector<HTMLElement>('.guide')!; g.scrollTop = g.querySelector<HTMLElement>('.slot.cur')!.offsetTop; });
    await columnRests(page);
    const g2 = (await page.locator('.guide').boundingBox())!;
    await swipe(page, [mid, g2.y + 20], [mid, g2.y + g2.height - 20]);
    await viewAfter(page, second);
    await removeStyle(page, 'height: 160px');
    expect(await view(page) === first, `a swipe down did not go to the previous step (${second} -> ${await view(page)})`);
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'the swipe down did not undo the answer of the previous card');
    await shot('04-card-after-swipe-down');
    expect(await answer(first) === second, `answering again did not move on (${await view(page)})`);

    // Back by the left screen edge, as the arrow does.
    /** An edge swipe; the screen once it has changed, or after 3 s. */
    const edgeSwipe = async () => {
      const from = await view(page);
      await swipe(page, [4, 400], [280, 410]);
      return viewAfter(page, from);
    };
    expect(await edgeSwipe() === first, `the edge swipe did not go back (${await view(page)})`);
    // Back by the browser's own back (a button, or Safari's edge swipe).
    await page.waitForTimeout(800); // on purpose: the app ignores a browser back within 0.7 s of its own edge swipe
    await page.goBack().catch(() => undefined);
    // On a card, Back undoes the tap and goes to the screen before, as the arrow does: from the first card, the intro.
    expect((await viewAfter(page, first)).startsWith('journey:intro'), `the browser back on the first card did not go back to the intro (${await view(page)})`);
    await click(page, 'intro-start');
    expect(await page.locator('[data-test="verdict"]').count() === 0, 'the browser back did not undo the tap on the card');
    expect((await edgeSwipe()).startsWith('journey:intro'), `the edge swipe on the first card did not go back to the intro (${await view(page)})`);
    expect(await edgeSwipe() === 'pick:list', `the edge swipe on the intro did not leave it (${await view(page)})`);
    expect(await edgeSwipe() === 'door:diagnosis', `the edge swipe on the bike choice did not lead to the door's list (${await view(page)})`);
    expect(await edgeSwipe() === 'home', `the edge swipe on the door's list did not lead home (${await view(page)})`);
    // No edge swipe on a main tab: nothing to go back to.
    await swipe(page, [4, 400], [280, 410]);
    await page.waitForTimeout(300); // on purpose: the screen must not change within it
    expect(await view(page) === 'home', 'an edge swipe on Care changed the screen');
    // Close on a card, then "Stop": the flow ends and Care shows again.
    await click(page, 'door-diagnosis');
    await click(page, 'diagnosis-gears-shift-badly');
    await click(page, 'pick-road-bike-stand');
    await click(page, 'intro-start');
    expect((await view(page)).startsWith('journey:card'), `no card to close (${await view(page)})`);
    await click(page, 'close');
    await click(page, 'confirm-ok');
    expect(await view(page) === 'home', `"Stop" did not leave the flow for Care (${await view(page)})`);
    expect(await page.evaluate(() => (window as any).__app.journey === null), '"Stop" left the flow open behind Care');
    expect(await page.locator('.modal').count() === 0, '"Stop" did not close the question');
    return { id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined };
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: [crashed(e), ...errors].join('; ') };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'extras/navigation', run: navigation }];
