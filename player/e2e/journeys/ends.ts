// extras/ends: how a problem answer ends a diagnosis and the routine check.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { URL, SHOTS, click, view, viewAfter, answer, nextCard, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * The ends of a diagnosis and the routine check (design boards R2DiagFound, R2Finding,
 * R2EndEarly): a problem answer in a diagnosis goes straight to its most likely cause, with Later; one in the routine
 * check stays with its to-do, "Continue the routine check" (recommended, the checks left; a swipe means it) and "See
 * what I found now", whose result lists what is not looked at yet and can still finish the check. No answer box has
 * "Show solution" or "Play again" (solutions play by themselves); "Choose again" stays.
 */
async function ends(browser: Browser): Promise<Result> {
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
    // The storage is cleared on a page of the app's address without the app: a reload while the app still loads
    // its 3D parts makes WebKit report the cancelled fetch as a page error.
    await page.goto(`${URL}robots.txt`);
    await page.evaluate(() => localStorage.clear());
    await page.goto(URL);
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
    // The current check's segment stays grey; a problem answer's segment turns red and stays red.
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

export const tests: E2eTest[] = [{ id: 'extras/ends', run: ends }];
