---
name: verify
description: Run this repo's checks (content check, unit tests, browser tests, a few screenshots) and report the results honestly. Quick level mid-task, before a commit or whenever you want to know the current state works before building on it; full level before a pull request with a bigger change (the pull-request skill says when), and whenever asked to verify.
---

# Verify

Run from the repo root.

- **Quick** (seconds; mid-task, before a commit): step 1, then `npm test -- --changed` instead of step 2 (`npm test -- --project logic` after a content change, since `--changed` misses it), and step 5.
- **Full** (before a pull request with a bigger change, or when asked): all steps.

1. `npm run check`. It must print `check passed`. On errors, fix them from the message and run it again.
2. `npm test`.
3. Browser tests, only when the change can break what they test: something under `player/src/ui/`, `player/src/stage/`, `core/`, `catalog/`, or `player/index.html`, `player/vite.config.ts`, `player/e2e/`, `player/src/main.ts`, `player/src/dom.ts`, `player/src/styles.css`, or the dependencies in `package.json` changed, compared with main: `git diff --name-only origin/main...HEAD` plus uncommitted changes (`git status --porcelain`). Not for content-only, tools-only or docs-only changes (the walker tests in `npm test` cover content). Then `npm run test:e2e`, once (about a minute). It keeps the machine busy for other sessions, so do not repeat it to be sure. It covers: the app starting without an error (`start-up`), `extras/navigation` (swipes, back, assistant button), one profile journey with the 3D view (`road-bike-stand/chain-falls-off-on-test-ride`, portrait and landscape), `extras/two-views` (two 3D views, one renderer) and `extras/link` (a link opens read-only); all in `player/e2e/run.ts`. While fixing a failure, re-run only that test with `npm run test:e2e -- --no-build --only <id>` (add the build back after a change under `player/src/`), then run the full set once before you open the pull request. Then read 2 to 4 PNGs (no more) in `scratch/shots/e2e/` that show the screens you changed (portrait and landscape where layout matters). Only the journey and `extras/two-views` show the 3D view.
4. If anything under `player/src/stage/` changed: the shots of the `check-3d` skill (steps 2 to 4), unless you ran them after your last change.
5. `npm run typecheck` if you changed TypeScript.

Report one line per command: passed, or failed with the first error lines quoted. Never say something passed without running it. If you skipped a step, say which one and why.

When done, run `npm run clean` as a command of its own (auto mode blocks it inside a combined command); it removes the screenshots.
