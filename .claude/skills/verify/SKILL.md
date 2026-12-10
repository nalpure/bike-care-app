---
name: verify
description: Run this repo's checks (content check, unit tests, browser tests, a few screenshots) and report the results honestly. Quick level mid-task, before a commit or whenever you want to know the current state works before building on it; full level before a pull request with a bigger change (the pull-request skill says when), and whenever asked to verify.
---

# Verify

Run from the repo root.

- **Quick** (seconds): step 1, then `npm test -- --changed` instead of step 2, and step 5. `--changed` runs the test files that import a file changed since the last commit, and misses a content change: after one run `npm test -- --project logic`. Other filters: `npm test -- <part of a path>` (`stage/steer`), `--project 3d` (`player/test/stage/`), `--project logic` (everything else).
- **Full** (before a pull request with a bigger change, or when asked): all steps.

1. `npm run check`. It must print `check passed`. Fix errors from the message and run it again.
2. `npm test`.
3. Browser tests, only when compared with main (`git diff --name-only origin/main...HEAD` plus `git status --porcelain`) something changed under `player/src/ui/`, `player/src/stage/`, `core/`, `catalog/`, `player/e2e/`, or `player/index.html`, `vite.config.ts`, `src/main.ts`, `src/dom.ts`, `src/styles.css`, or the dependencies in `package.json`. Not for content-only, tools-only or docs-only changes. Then `npm run test:e2e` once (about a minute; it keeps the machine busy, so do not repeat it to be sure). It builds the player and runs, in headless Chromium: `start-up` (no console or page error), `extras/navigation`, one profile journey with the 3D view (`road-bike-stand/chain-falls-off-on-test-ride`, portrait and landscape; its ending is compared with the check's), `extras/two-views`, `extras/link`, and more (one file per topic in `player/e2e/journeys/`; the runner is `player/e2e/run.ts`, shared helpers `player/e2e/lib.ts`; **a new journey goes in the file of its topic**, a new topic is a new file there that exports `tests`). While fixing a failure re-run only that test: `npm run test:e2e -- --no-build --only <id>` (without `--no-build` after a change under `player/src/`). Then read 2 to 4 PNGs in `scratch/shots/e2e/` that show the screens you changed (portrait and landscape where layout matters); only the journey and `two-views` show the 3D view.
   After a change to touch, scrolling, the card column, animations or full screen, also `npm run test:e2e -- --browser webkit` (Safari's engine with an iPhone's screen and touch; once per machine `npx playwright install webkit`). What it cannot show of an iPhone: the header of `player/e2e/run.ts`.
4. If anything under `player/src/stage/` changed: a change that must change nothing is proven by `tools/stage-digest.ts` (`--clips` for animations), no shots; run the shots of the `check-3d` skill only when the 3D view is meant to look different, with `--only <bike>` for the bikes it affects. Skip it if you ran it after your last change.
5. `npm run typecheck` if you changed TypeScript.

Report one line per command: passed, or failed with the first error lines quoted. Never say something passed without running it. If you skipped a step, say which and why.

When done, run `npm run clean` as a command of its own (auto mode blocks it inside a combined command); it removes the screenshots.
