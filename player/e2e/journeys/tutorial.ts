// extras/tutorial: a tutorial card with a mouse (pager, hint, answers' sheet, fix, progress bar).
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from 'playwright';
import { SHOTS, click, view, viewAfter, cardNow, openTutorialCard, shot_fail, crashed, type E2eTest, type Result } from '../lib.js';

/**
 * A tutorial card with problem answers, on a laptop with a mouse: the pager at the bottom right
 * with tooltips that name the keys, "Scroll for the next step" until the first move, no "Needs:" line, one chip that
 * opens the answers in a sheet, a picked answer's fix in place of the step text (its solution loops in 3D), "None of
 * these" undoing it, and the tutorial's one progress bar that glides (the same bar from card to card).
 */
async function tutorial(browser: Browser): Promise<Result> {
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
    // its fade, up to 2 s (a slow machine such as CI's needs more than 300 ms)
    await page.waitForFunction(() => getComputedStyle(document.querySelector('[data-test="pg-next"] .tip')!).opacity === '1', null, { timeout: 2000 }).catch(() => undefined);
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

export const tests: E2eTest[] = [{ id: 'extras/tutorial', run: tutorial }];
