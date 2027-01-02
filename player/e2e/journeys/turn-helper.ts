// extras/turn-helper: turning a control on a card, read with dirty hands at arm's length: what to turn and the one big
// button fit the screen without scrolling, the 3D view turns the same way, the chain that came off, the counter card, a
// small question, and an ending with what to put back. On a made-up job (tools/test/turn-job.ts).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { Session } from '../../../core/journey.js';
import { turnBox } from '../../../tools/test/turn-job.js';
import { SHOTS, click, crashed, openJourney, shot_fail, watchErrors, type E2eTest, type Result } from '../lib.js';

const SIZES = { portrait: [390, 780], landscape: [780, 390], small: [320, 568] } as const;

/** Drives a fresh journey to this card. */
function to(j: any, id: string): void {
  for (let i = 0; i < 40; i++) {
    const s = j.screen();
    if (s.kind === 'intro') j.startFlow();
    else if (s.kind === 'made-for') j.acceptMadeFor();
    else if (s.kind === 'tools') j.startTutorial();
    else if (s.kind !== 'card') throw new Error(`no way to ${id}: ${s.kind}`);
    else if (s.card.id === id) return;
    else j.next();
  }
}

/** Which of these are not wholly on the screen, or too small for a thumb. */
const unseen = (page: Page, tests: string[], min: number) => page.evaluate(([ids, px]) => (ids as string[]).flatMap((t) => {
  const r = document.querySelector(`.slot.cur [data-test="${t}"]`)?.getBoundingClientRect();
  if (!r || !r.width) return [`no ${t}`];
  if (r.top < 0 || r.left < 0 || r.bottom > innerHeight + 1 || r.right > innerWidth + 1) return [`${t} is cut (${Math.round(r.top)} to ${Math.round(r.bottom)} of ${innerHeight})`];
  return r.height < (px as number) ? [`${t} is ${Math.round(r.height)} px high`] : [];
}), [tests, min] as const);

const solution = (page: Page) => page.evaluate(() => (window as any).__app.stage.sol?.list?.[0]?.caption as string | undefined);

async function size(browser: Browser, name: keyof typeof SIZES, bundle: string): Promise<Result> {
  const id = `extras/turn-helper/${name}`;
  const [width, height] = SIZES[name];
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  watchErrors(page, errors);
  const dir = join(SHOTS, 'turn-helper', name);
  mkdirSync(dir, { recursive: true });
  const shot = (n: string) => page.screenshot({ path: join(dir, `${n}.png`) });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const text = async (sel: string) => (await page.locator(sel).count()) ? (await page.locator(sel).first().innerText()).replace(/\s+/g, ' ') : '';
  const cur = '.guide > .slot.cur';
  const world = (barrel = 'shifter') => ({ bike: { id: 'b', name: 'Bike', facts: { 'drive.barrel_adjuster': barrel }, findings: [], added: '2026-01-01', done: {} }, tools: [], session: new Session(), date: '2026-01-15' });
  const open = (act: (j: any) => void, barrel?: string) => openJourney(page, world(barrel), { tutorial: 'test-detours' }, act, bundle);
  const pick = async (answer: string) => {
    await page.locator(`${cur} [data-test="ask-chip"]`).click();
    await page.locator(`.modal [data-test="btn-${answer}"]`).click();
  };
  try {
    // the turn helper
    await open((j) => to(j, 'climb'));
    await page.waitForFunction(() => !!(window as any).__app.stage.v?.model, null, { timeout: 20000 });
    await pick('late');
    let t = await text(cur);
    expect(t.includes('The wheel stands still.'), `the helper does not open with the wheel standing still: ${t}`);
    expect(/cable adjuster/i.test(t) && /quarter turn/i.test(t) && /counterclockwise/i.test(t) && t.includes('the side where the cable goes in'), `the helper does not say what to turn, how far and which way: ${t}`);
    expect(await page.locator(`${cur} [data-test="turn-arrow"][data-way="counterclockwise"]`).count() === 1, 'no arrow that turns counterclockwise');
    for (const u of await unseen(page, ['turn-arrow', 'turn-amount', 'turn-turned'], 24)) errors.push(`turn: ${u}`);
    for (const u of await unseen(page, ['turn-turned'], 56)) errors.push(`turn: ${u}`);
    expect(/counterclockwise/.test(await solution(page) ?? ''), `the 3D view does not turn it (${await solution(page)})`);
    await shot('01-turn');
    await click(page, 'turn-turned');
    t = await text(cur);
    expect(t.includes('Click once through the sprockets.') && !t.includes('The wheel stands still.'), `after the turn the test to repeat does not show: ${t}`);
    for (const u of await unseen(page, ['turn-good'], 56)) errors.push(`test: ${u}`);
    for (const u of await unseen(page, ['turn-better', 'turn-same', 'turn-worse'], 44)) errors.push(`test: ${u}`);
    expect(await solution(page) === undefined, 'the 3D view still turns while the user tests');
    await shot('02-test');
    await click(page, 'turn-worse');
    expect(await page.locator(`${cur} [data-test="turn-arrow"][data-way="clockwise"]`).count() === 1, 'worse at the first turn does not turn the arrow round');
    expect(/: .*\bclockwise/.test(await solution(page) ?? ''), `worse at the first turn does not turn the 3D view round (${await solution(page)})`);
    await shot('03-worse');
    await click(page, 'turn-turned');
    await click(page, 'turn-good');
    expect(await page.locator(`${cur} .turnbox`).count() === 0, 'the helper stays open after "Good now"');
    await shot('04-good');

    // the chain came off, from a card on which it moves
    await click(page, 'chain-off');
    await shot('05-chain');
    await page.locator('.modal [data-test="chain-frame"]').click();
    t = await text(cur);
    expect(t.includes('Put the chain back on') && /extra step/i.test(t) && t.includes('Do not ride.'), `the chain's way does not start with its own card, marked as extra, and forbid riding: ${t}`);
    await shot('06-detour');

    // the small question under an answer
    await open((j) => { to(j, 'smallest'); j.tap('stays'); });
    expect((await text(cur)).includes('Is it tight or loose?'), 'the small question does not show');
    await page.locator(`${cur} [data-test="btn-stays/tight"]`).scrollIntoViewIfNeeded();
    await shot('07-question');
    await click(page, 'btn-stays/tight');
    expect((await text(`${cur} [data-test="turn-stop"]`)) === 'It goes in no further', 'no button for a screw that goes no further');
    await shot('08-stop');

    // an adjuster in the middle of the cable: no clock words, so no arrow either
    await open((j) => { to(j, 'climb'); j.tap('late'); }, 'inline');
    t = await text(cur);
    expect(/longer/.test(t) && !/clockwise/.test(t) && await page.locator(`${cur} [data-test="turn-arrow"]`).count() === 0, `without a side to look from, the helper still names a way round: ${t}`);
    await shot('09-no-clock');

    // a card that only counts
    await open((j) => to(j, 'loosen'));
    await page.locator(`${cur} [data-test="count-add"]`).scrollIntoViewIfNeeded();
    await click(page, 'count-add');
    await click(page, 'count-add');
    expect(/1 full turn/.test(await text(`${cur} .countbox`)), `the counter does not count (${await text(`${cur} .countbox`)})`);
    await shot('10-count');
    await click(page, 'count-less');
    expect(/half a turn/i.test(await text(`${cur} .countbox`)), `"One less" does not take one back (${await text(`${cur} .countbox`)})`);

    // an ending: what to put back, the riding advice, the shop, the assistant, and the way back
    await open((j) => { to(j, 'climb'); j.tap('late'); for (let i = 0; i < 4; i++) { j.turn('turned'); j.turn('same'); } });
    t = await text('section.screen');
    expect(t.includes('Turning more does not help') && t.includes('Cable adjuster: 1 full turn clockwise') && t.includes('You can ride gently.'), `the ending does not say what happened, what to undo and if riding is fine: ${t}`);
    for (const b of ['find-shop', 'ask', 'back-to-step']) expect(await page.locator(`[data-test="${b}"]`).count() === 1, `the ending has no ${b}`);
    await shot('11-ending');
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide <= 0, `the ending is ${wide} px too wide`);
    await click(page, 'back-to-step');
    expect(await page.locator(`${cur} [data-test="card-climb"]`).count() === 1, 'Back to the step does not lead to the step');
  } catch (e) {
    errors.push(`crash: ${crashed(e)}`);
    await shot_fail(page, dir);
  }
  await ctx.close();
  return { id, ending: errors.length ? 'problems' : 'ok', expected: 'ok', error: errors.join('\n    ') || undefined };
}

export const tests: E2eTest[] = [{
  id: 'extras/turn-helper',
  run: async (browser) => {
    const box = turnBox();
    try {
      const { bundle } = box.run();
      if (!bundle) throw new Error('the made-up job does not pass the check');
      const out: Result[] = [];
      for (const n of Object.keys(SIZES) as Array<keyof typeof SIZES>) out.push(await size(browser, n, bundle));
      return out;
    } finally {
      box.dispose();
    }
  },
}];
