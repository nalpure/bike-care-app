---
name: verify
description: Run this repo's full verification (content check, unit tests, e2e journeys, a few screenshots) and report the results honestly. Use once before opening a pull request or pushing to main (not before every commit), and whenever asked to verify.
---

# Verify

Run from the repo root.

1. `npm run check`. It must print `check passed`. On errors, fix them from the message and run it again.
2. If `player/src/stage/registry.ts` changed: `npm run manifest`, then `npm run check` again.
3. `npm test`.
4. If anything under `player/` or `build/bundle.json` changed: `npm run test:e2e`, once. It is slow and keeps the machine busy for other sessions, so do not repeat it to be sure. While fixing a failure, re-run only that journey with `npm run test:e2e -- --no-build --only <id>` (add the build back after a change under `player/src/`), then run the full set once before you open the pull request or push. Then read 2 to 4 PNGs (no more) in `scratch/shots/e2e/` that show the screens you changed (portrait and landscape where layout matters). Only the journeys in `WITH_3D` and the `extras/*` journeys (both in `player/e2e/run.ts`) show the 3D view.
5. If anything under `player/src/stage/` changed: the shots of the `check-3d` skill (steps 2 to 4), unless you ran them after your last change.
6. `npm run typecheck` if you changed TypeScript.

Report one line per command: passed, or failed with the first error lines quoted. Never say something passed without running it. If you skipped a step, say which one and why.

When done, run `npm run clean` as a command of its own (auto mode blocks it inside a combined command); it removes the screenshots.
