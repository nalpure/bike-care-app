// The guide that asks for its part: one journey per family of derailleurs from the menu to the last card, and a stop;
// the part is remembered on the bike. Text only but for the first: what is tested is the finder, not the 3D view.
import type { Browser } from 'playwright';
import { click, nextCard, onGarage, view, viewAfter, type E2eTest, type Garage, type Result } from '../lib.js';

const RD = 'drive.rear_derailleur_model';
const bike = (id: string, facts: object = {}) => ({ id, name: `Bike ${id}`, added: '2026-01-15', findings: [], done: {}, facts });

/** From the garage's list to the finder of the guide, for this bike. */
async function toFinder(page: Garage['page'], id: string): Promise<void> {
  await page.locator('.tabbar button[data-tab="home"]').click();
  await click(page, 'door-tutorial');
  await click(page, 'tutorial-adjust-rear-gears');
  await click(page, `pick-${id}`);
}

/** From the screen after the comparison to the end; the cards seen on the way. */
async function toTheEnd(page: Garage['page']): Promise<string[]> {
  const seen: string[] = [];
  for (let i = 0; i < 40; i++) {
    const v = await view(page);
    const [, kind, id] = v.split(':');
    if (kind === 'question') await click(page, 'answer-shifter');
    else if (kind === 'tools') await click(page, 'tools-ok');
    else if (kind === 'choice') await click(page, 'choice-upside_down');
    else if (kind === 'card') {
      seen.push(id!);
      if (await nextCard(page) === v) return [...seen, 'stuck'];
      continue;
    } else return [...seen, kind!];
    await viewAfter(page, v);
  }
  return [...seen, 'too long'];
}

const type = (page: Garage['page'], text: string) => page.locator('[data-test="part-text"]').fill(text);
/** small: everything to tap is at least 44 px high and nothing is wider than the phone */
async function fits({ page, expect }: Garage, where: string): Promise<void> {
  const bad = await page.evaluate(() => {
    const out = [...document.querySelectorAll<HTMLElement>('.partscreen button, .partsheet button, .partsheet summary, .partfield input')]
      .filter((e) => e.checkVisibility()).map((e) => ({ r: e.getBoundingClientRect(), n: e.dataset.test ?? e.textContent }))
      .filter(({ r }) => r.height < 43.5 || r.right > innerWidth + 0.5).map(({ r, n }) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (document.documentElement.scrollWidth > innerWidth) out.push('the page scrolls sideways');
    return out;
  });
  expect(!bad.length, `${where}: ${bad.join(', ')}`);
}

/** Typed with a slip, remembered; the next start takes one confirm. */
const typed = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/find-part-eagle', [bike('a')], async (g) => {
  const { page, expect, shot, text, stored } = g;
  await toFinder(page, 'a');
  await shot('01-intro');
  await click(page, 'intro-parts');
  await shot('02-list');
  await fits(g, 'the list');
  await page.locator('[data-test="list-filter"]').fill('deore 12');
  await page.locator('.partsheet summary').first().click();
  await shot('03-list-open');
  await click(page, 'part-sheet-close');
  await click(page, 'intro-start');
  expect(await view(page) === 'journey:find-part:', `the guide does not open with the finder (${await view(page)})`);
  await shot('04-find');
  await fits(g, 'the finder');
  await type(page, 'm61');
  await shot('05-typing');
  await type(page, 'shimno doere');
  await shot('06-ask-cable');
  await click(page, 'pick-mechanical');
  expect(await view(page) === 'journey:part-look:', `a cable does not settle which Deore it is (${await view(page)})`);
  await shot('07-after-cable');
  await click(page, 'back');
  await type(page, 'SL-M6100');
  await shot('08-shifter');
  // a sheet over the finder does not lose what is typed
  await type(page, 'sx eagel');
  await click(page, 'part-nothing');
  await shot('09-photo');
  await click(page, 'photo-found');
  expect(await page.locator('[data-test="part-text"]').inputValue() === 'sx eagel', 'the sheet lost the typed text');
  await shot('10-fits');
  await click(page, 'part-next');
  expect(await view(page) === 'journey:part-look:', `the answer does not lead to the comparison (${await view(page)})`);
  await shot('11-look');
  await fits(g, 'the comparison');
  await click(page, 'part-checked');
  await shot('12-checked');
  await click(page, 'part-sheet-close');
  await click(page, 'back');
  expect(await page.locator('[data-test="part-text"]').inputValue() === 'sx eagel', 'Back lost the typed text');
  await click(page, 'part-next');
  await click(page, 'part-accept');
  const end = await toTheEnd(page);
  expect(end.at(-1) === 'done' && end.includes('push-by-hand') && !end.includes('flip-switch-off'), `SRAM Eagle: ${end.join(' > ')}`);
  await shot('13-done');
  await click(page, 'mark-done');
  const b = await stored('a');
  expect(b.facts[RD] === 'SRAM SX Eagle RD-SX-1-B1' && !!b.done['adjust-rear-gears'], `stored: ${JSON.stringify([b.facts, b.done])}`);

  await toFinder(page, 'a');
  await click(page, 'intro-start');
  expect(await text('part-saved') !== '' && await page.locator('[data-test="part-remember"]').count() === 0, 'a remembered part is not confirmed as such');
  await shot('14-saved');
  await click(page, 'part-accept');
  expect((await view(page)).startsWith('journey:tools'), `a remembered part takes more than one confirm (${await view(page)})`);
}, { textOnly: true });

/** A word tapped on the wall and questions; a code read on the part. */
const tapped = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/find-part-shimano', [bike('a'), bike('b')], async (g) => {
  const { page, expect, shot } = g;
  await page.setViewportSize({ width: 320, height: 568 });
  await toFinder(page, 'a');
  await click(page, 'intro-start');
  await shot('01-find');
  await fits(g, 'the finder on a small phone');
  await click(page, 'word-Deore');
  await click(page, 'pick-mechanical');
  for (let i = 0; i < 3 && await view(page) === 'journey:find-part:'; i++) {
    await shot(`02-count-${i}`);
    await fits(g, 'the count');
    await click(page, 'pick-12');
  }
  await shot('03-look');
  await fits(g, 'the comparison on a small phone');
  await click(page, 'part-accept');
  let end = await toTheEnd(page);
  expect(end.at(-1) === 'done' && end.includes('flip-switch-off'), `Deore: ${end.join(' > ')}`);
  await click(page, 'mark-done');

  await toFinder(page, 'b');
  await click(page, 'intro-start');
  await type(page, 'RD TY300');
  await click(page, 'part-next');
  await shot('04-tourney');
  await click(page, 'part-remember');
  await click(page, 'part-accept');
  end = await toTheEnd(page);
  expect(end.at(-1) === 'done' && !end.includes('flip-switch-off'), `Tourney: ${end.join(' > ')}`);
  const b = await g.stored('b');
  expect(!(RD in b.facts), 'the part was stored with the switch off');
}, { textOnly: true });

/** Two families that look alike, and the stops. */
const stops = (browser: Browser): Promise<Result> => onGarage(browser, 'extras/find-part-stops', [bike('a')], async (g) => {
  const { page, expect, shot, text } = g;
  await toFinder(page, 'a');
  await click(page, 'intro-start');
  await type(page, 'sram eagle 12 cable');
  await shot('01-compare');
  await fits(g, 'two drawings');
  await click(page, 'look-sram-transmission');
  expect(await view(page) === 'journey:part-stop:' && (await text('why')).includes('screws'), `a part that is not covered: ${await view(page)}, "${await text('why')}"`);
  await shot('02-stop');
  await fits(g, 'the stop');
  await click(page, 'part-ask');
  expect((await page.locator('[data-test="ask-message"]').inputValue()).includes('sram eagle 12 cable'), 'the message does not say what was read');
  await shot('03-ask');
  await click(page, 'part-sheet-close');
  await click(page, 'part-again');
  await type(page, 'chorus');
  await shot('04-unknown');
  await click(page, 'part-next');
  await shot('05-stop-unknown');
  await click(page, 'part-again');
  await click(page, 'part-none');
  await click(page, 'answer-hub_gear');
  await click(page, 'keep-skip');
  expect((await text('why')).startsWith('Hub gears'), `another kind of gears: "${await text('why')}"`);
  await shot('06-stop-hub');
  await click(page, 'find-shop');
  expect(await view(page) === 'journey:shop:', `no way to the shop (${await view(page)})`);
}, { textOnly: true });

export const tests: E2eTest[] = [
  { id: 'extras/find-part-eagle', run: typed },
  { id: 'extras/find-part-shimano', run: tapped },
  { id: 'extras/find-part-stops', run: stops },
];
