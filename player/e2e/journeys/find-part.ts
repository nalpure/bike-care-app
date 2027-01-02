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
    else if (kind === 'keep') await click(page, 'keep-skip');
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

/** The part screens have the assistant in their top bar: the floating button would lie on the picture. */
async function assistantAside({ page, expect }: Garage, where: string): Promise<void> {
  const seen = await page.evaluate(() => ({
    floats: !!document.querySelector<HTMLElement>('.assist')?.checkVisibility(),
    inBar: !!document.querySelector('.partscreen .wh [data-test="part-assistant"], .partscreen .cta [data-test="ask"]'),
  }));
  expect(!seen.floats && seen.inBar, `${where}: the assistant floats over the content or is missing (${JSON.stringify(seen)})`);
}
const shown = (page: Garage['page'], selector: string) => page.evaluate((s) => [...document.querySelectorAll<HTMLElement>(s)].some((e) => e.checkVisibility()), selector);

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
  await assistantAside(g, 'the finder');
  expect(await shown(page, '[data-test="where-on-bike"] .pb-need'), 'the finder does not show where on the bike the part is');
  expect(await shown(page, '[data-test="part-nothing"]'), 'the finder has no way on for who can read nothing');
  await type(page, 'm61');
  await shot('05-typing');
  await type(page, 'shimno doere');
  await shot('06-ask-cable');
  await click(page, 'pick-mechanical');
  expect(await view(page) === 'journey:find-part:', `"Deore" and a cable are taken for one family (${await view(page)})`);
  await shot('07-after-cable');
  // a brand alone: a few words to tap, the rest on demand
  await type(page, 'shimano');
  const words = page.locator('[data-test="answer-ask"] .cb');
  const few = await words.count();
  await shot('07b-words');
  expect(few > 5 && few <= 13, `a brand alone offers ${few} words at once`);
  if (await shown(page, '[data-test="pick-more"]')) {
    await click(page, 'pick-more');
    expect(await words.count() > few && await words.nth(few - 1).evaluate((e) => e === document.activeElement), '"More" shows no more words, or loses the focus');
  }
  await type(page, 'SL-M6100');
  await shot('08-shifter');
  expect(await shown(page, '[data-test="where-on-bike"] .pb-read') && await shown(page, '[data-test="where-on-bike"] .pb-need'), 'another part than asked for: the bike does not show both places');
  await type(page, 'chorus');
  expect((await text('answer-unknown')).includes('chorus') && await shown(page, '.partscreen .partpic'), 'an unknown word is not named, or the picture that helps to read is gone');
  // the keyboard hides the lower part of the page: what it hides can be scrolled up
  await page.evaluate(() => {
    Object.defineProperty(visualViewport!, 'height', { value: innerHeight - 300, configurable: true });
    visualViewport!.dispatchEvent(new Event('resize'));
  });
  const room = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('.partscreen .scroll')!;
    const v = parseFloat(getComputedStyle(el).paddingBottom);
    Reflect.deleteProperty(visualViewport!, 'height');
    visualViewport!.dispatchEvent(new Event('resize'));
    return [v, parseFloat(getComputedStyle(el).paddingBottom)];
  });
  expect(room[0]! >= 300 && room[1]! < 120, `with the keyboard open the page has ${room[0]} px below, without it ${room[1]}`);
  // a sheet over the finder does not lose what is typed
  await type(page, 'sx eagel');
  expect(!await shown(page, '[data-test="part-nothing"]'), '"I can\'t read anything" stands under an answer');
  const answer = await page.locator('[data-test="part-answer"]').textContent();
  expect(!/skipped|read as/i.test(answer ?? '') && /took that as SX Eagle/i.test(answer ?? ''), `the answer says "${answer}"`);
  await page.evaluate(() => (window as any).__app.openOverlay({ k: 'part', sheet: 'photo' }));
  await shot('09-photo');
  await click(page, 'photo-found');
  expect(await page.locator('[data-test="part-text"]').inputValue() === 'sx eagel', 'the sheet lost the typed text');
  await shot('10-fits');
  await click(page, 'part-next');
  expect(await view(page) === 'journey:part-look:', `the answer does not lead to the comparison (${await view(page)})`);
  await shot('11-look');
  await fits(g, 'the comparison');
  await assistantAside(g, 'the comparison');
  await page.setViewportSize({ width: 780, height: 390 });
  await shot('11-look-landscape');
  await fits(g, 'the comparison in landscape');
  const beside = await page.evaluate(() => {
    const pic = document.querySelector('.partscreen .partpic')!.getBoundingClientRect();
    return document.querySelector('.partscreen .musts')!.getBoundingClientRect().left >= pic.right && pic.bottom <= innerHeight;
  });
  expect(beside, 'in landscape the numbered points do not stand beside the whole picture');
  await page.setViewportSize({ width: 390, height: 780 });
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
  // the count question by itself: which words lead to it depends on the parts in the content
  await page.evaluate(() => { (window as any).__app.journey.partAnswer = () => ({ kind: 'ask', what: 'count', options: ['9', '10', '11', '12'], parts: [], read: [], skipped: [] }); });
  await type(page, 'x');
  expect(await shown(page, '[data-test="count-picture"]') && await page.locator('[data-test="count-how"] li').count() >= 3, 'the count is asked without a picture and steps');
  await shot('01b-count');
  await fits(g, 'the count on a small phone');
  await page.evaluate(() => { delete (window as any).__app.journey.partAnswer; });
  await click(page, 'part-clear');
  await click(page, 'word-Deore');
  await click(page, 'pick-mechanical');
  await shot('02-count');
  await click(page, 'pick-12');
  await shot('02b-lever');
  await fits(g, 'with or without a lever');
  await click(page, 'look-shimano-switch');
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
  const pair = await page.evaluate(() => [...document.querySelectorAll<SVGSVGElement>('.partpair svg')].map((s) => {
    const r = s.getBoundingClientRect(); // how many pixels one unit of the drawing gets
    return Math.min(r.width / s.viewBox.baseVal.width, r.height / s.viewBox.baseVal.height);
  }));
  expect(pair.length === 2 && pair.every((x) => x > 1), `the two pictures do not show the difference large (${pair.map((x) => x.toFixed(2))} px a unit)`);
  await click(page, 'look-sram-transmission');
  expect(await view(page) === 'journey:part-stop:' && (await text('why')).includes('screws'), `a part that is not covered: ${await view(page)}, "${await text('why')}"`);
  await shot('02-stop');
  await fits(g, 'the stop');
  await assistantAside(g, 'the stop');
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
