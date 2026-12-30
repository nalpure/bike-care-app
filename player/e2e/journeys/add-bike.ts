// extras/add-bike: adding a bike by name, field by field (ui/addbike.ts), in the garage and before a flow.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright';
import { URL, SHOTS, addStyle, click, view, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * Garage: "Add a bike", then Specialized → Allez → Elite → 2020, each field offering only what fits the one above; the
 * screen then lists what is now known per system, with its parts. Size and colour are optional; the bike is saved
 * as its catalog model. Before a flow: an unknown bike named the same way starts the shifting guide past the
 * questions its model answers.
 */
async function addBike(browser: Browser): Promise<Result> {
  const id = 'extras/add-bike';
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const dir = join(SHOTS, 'portrait', 'add-bike');
  mkdirSync(dir, { recursive: true });
  const expect = (ok: boolean, what: string) => ok || errors.push(what);
  const shot = (name: string) => page.screenshot({ path: join(dir, `${name}.png`) });
  const outcome = (): Result => ({ id, ending: 'ok', expected: 'ok', error: errors.length ? errors.join('; ') : undefined });
  /** The texts of the options the open field offers (not "Use what I typed"). */
  const offered = () => page.locator('.afield.open .chips .cb:not([data-test="add-use"])').allInnerTexts();
  /** Picks the field's option; a missing one is an error, not a 30 s wait. */
  const choose = async (field: string, option: string) => {
    const open = await page.locator(`.afield.open[data-test="add-field-${field}"]`).count();
    const there = await page.locator(`[data-test="add-opt-${option}"]`).count();
    if (!open || !there) return !!errors.push(`the ${field} field is not open or does not offer ${option} (offers ${(await offered()).join(', ')})`);
    await click(page, `add-opt-${option}`);
    return true;
  };
  const fields = async (p: Page) => {
    expect((await offered()).join(',') === 'Specialized', `the brand field does not offer the catalog's brand (${(await offered()).join(', ')})`);
    // typing filters the offer
    await p.locator('[data-test="add-input-brand"]').fill('speci');
    expect((await offered()).join(',') === 'Specialized', `typing "speci" does not leave Specialized (${(await offered()).join(', ')})`);
    if (!(await choose('brand', 'Specialized'))) return false;
    expect((await offered()).join(',') === 'Allez,Tarmac,Diverge,Sirrus,Crosstrail,Turbo Como,Turbo Vado,Epic,Demo', `the model field does not offer Specialized's models (${(await offered()).join(', ')})`);
    if (!(await choose('model', 'Allez'))) return false;
    if (!(await choose('version', 'Elite'))) return false;
    expect((await offered()).includes('Not sure'), 'the year field does not offer "Not sure"');
    if (!(await choose('year', '2020'))) return false;
    return true;
  };
  try {
    await page.goto(`${URL}robots.txt`);
    await page.evaluate(() => localStorage.clear());
    await page.goto(URL);
    await click(page, 'notice-ok');
    await addStyle(page, '.toast { display: none !important; }');

    // The garage
    await page.locator('.tabbar button', { hasText: 'Garage' }).click();
    await click(page, 'add-bike');
    expect(await view(page) === 'add:fields', `"Add a bike" did not open the fields (${await view(page)})`);
    await shot('01-fields');
    if (!(await fields(page))) return outcome();
    const known = await page.locator('[data-test="add-known"]').innerText().catch(() => '');
    expect(/Gears[\s\S]*Shimano 105 R7000/.test(known), `the known list does not show the Gears with the Shimano 105 R7000 parts (${known.slice(0, 200)})`);
    expect(!/E-system/.test(known), 'the known list shows an E-system on a bike without a motor');
    await page.locator('[data-test="add-found"]').scrollIntoViewIfNeeded();
    await shot('02-found');
    await click(page, 'add-next');
    expect(await view(page) === 'add:extra', `"Next" did not open size and colour (${await view(page)})`);
    await click(page, 'add-size-56');
    await shot('03-size-colour');
    await click(page, 'add-save');
    const v = await view(page);
    expect(v.startsWith('bike:'), `saving did not open the new bike (${v})`);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bike-app/v2') ?? '{}').bikes?.at(-1));
    expect(stored?.name === 'Specialized Allez Elite', `the new bike is not named "Specialized Allez Elite" (${stored?.name})`);
    expect(JSON.stringify(stored?.spec) === JSON.stringify({ model: 'specialized-allez-elite', year: 2020, size: '56' }), `the new bike is not stored as its catalog model (${JSON.stringify(stored?.spec)})`);
    expect(JSON.stringify(stored?.facts) === '{}', `the catalog's values were copied into the bike's facts (${JSON.stringify(stored?.facts)})`);
    await shot('04-bike');

    // Before a flow: an unknown bike, named field by field
    await click(page, 'bike-back');
    await page.locator('.tabbar button', { hasText: 'Care' }).click();
    await click(page, 'door-tutorial');
    await click(page, 'tutorial-adjust-rear-shifting');
    await click(page, 'pick-unknown');
    await click(page, 'unknown-complete');
    expect(await view(page) === 'pick:form', `"Add the complete bike" did not open the fields (${await view(page)})`);
    if (!(await fields(page))) return outcome();
    await click(page, 'add-continue');
    await click(page, 'intro-start');
    // gear type and shifting come from the model: the guide asks only for the barrel adjuster
    expect(await view(page) === 'journey:question:drive.barrel_adjuster', `the guide asks what the model already says (${await view(page)})`);
    return outcome();
  } catch (e: any) {
    await shot_fail(page, dir);
    return { id, ending: 'crashed', expected: 'ok', error: crashed(e) };
  } finally {
    await ctx.close();
  }
}

export const tests: E2eTest[] = [{ id: 'extras/add-bike', run: addBike }];
