# Map of the repo

Where things are and which guide to load; how an area works is in that area's `CLAUDE.md`, next to its code.

## How data flows

```
 content/ + profiles/ + schema/ ──► the check ──────► bundle, in memory ──► player/ (the app)
 repair text (YAML), test bikes,    tools/lib/run.ts   (npm run dev and build serve it; tests use it; only npm run dev adds `variants`)
 the JSON Schema of every field     = npm run check ─► reviews/  what reviewers read (committed): flows/<flow>.md, journeys/, sheet.md, index.md
                                           └──────────► build/  report.md (paths, times, shop share, rules), bundle.json (git-ignored)
                                        │
 catalog/3d.ts (the 3D names content may use: plain data, no imports) ──► read directly by the check and by the 3D view
 content/nodes.yaml (the texts of those nodes) ──► the check (rule node-text) ──► the bundle's `nodes` ──► the 3D view (`stageContent`)
 content/states.yaml `scene` (pose, hidden nodes of a state label; rules unknown-pose, unknown-node) ──► the bundle's `states` ──► the 3D view (`stageContent`)

                           core/ (conditions, resolver, Content, Journey, garage, links, walker)
                           the check walks the test bikes with it, the app runs all of it; core imports nothing outside itself

 assets-src/ (source models) ──► npm run parts ──► player/public/parts/ (parts library) ──► player/src/stage/ (3D view)
                                 npm run parts:mounts, parts:rig ──► player/src/stage/mounts.ts, rd-rig.ts
```

- All repair knowledge lives in `content/`; the player reads only the bundle. It evaluates conditions and plans flows with the code it shares with the build tool (`core/conditions.ts`, `core/resolve.ts`), so the app and the reviewed output cannot drift apart. Nothing is planned on the phone.
- The test bikes' journeys are walked once, by core (`core/walk.ts`): the build renders `reviews/journeys/` from the walks and the player tests use the same walker. The committed journey files are the cross-check: a diff there after a change to core is a change for the user.
- Each flow also walks every test bike in every holding option and position (its variants, `tools/lib/variants.ts`, with default taps): `reviews/flows/<flow>.md` links each card to the dev app (`#card=<flow>/<card>@<variant>`, opened by walking that variant to the card), and the dev server's bundle carries the variants for the review grid. Review units and the ledger: `tools/CLAUDE.md`.
- A link (`core/link.ts`: page address + `#r=` the recording of a journey) reproduces any screen of any flow read-only, without touching the garage; `?dev` shows "Copy link" (`player/CLAUDE.md`, Developer tools). Every feedback note stores the link of its screen; `engine/notes.ts` turns notes into the Notes tab lines and the export text (`docs/sharing.md`).
- The words content, build tool and app share (fact, check, card, job, flow, finding …): `docs/architecture/content-model.md`.

## Areas

| Area | Folders | Guide |
| --- | --- | --- |
| Content: tutorials, diagnoses, the routine check, facts, cards, checks, test bikes | `content/` (one file per job in `jobs/`, shared blocks beside it), `profiles/` (test bikes), `schema/` (every field) | `content/CLAUDE.md` |
| Build tool, its rules, the review output | `tools/` (`check.ts`, `lib/`, `walk.ts`, `review.ts`, `test/`) | `tools/CLAUDE.md` |
| Core: the flow logic the build and the app share (conditions, resolver, `Content`, `Journey`, garage, links, the walker) | `core/` (imports nothing outside itself; `tools/test/imports.test.ts` enforces who may import what) | `core/CLAUDE.md` |
| App: screens, navigation, storage | `player/` (`src/engine/` storage, bikes, notes, no DOM; `src/ui/` screens; `src/dom.ts`; `test/`, `e2e/`) | `player/CLAUDE.md`, then `src/engine/` or `src/ui/` |
| 3D view: bike drawing, camera, animations | `player/src/stage/` (also `library.md`, `gaps.md`) | `player/src/stage/CLAUDE.md` |
| 3D catalog: every 3D name content may use (nodes, groups, views, clips, motions, poses; no texts, those are `content/nodes.yaml`) | `catalog/3d.ts` (plain data, imports nothing; `PLANNED` holds names content may use before the 3D view builds them; the check and the 3D view read it directly, nothing to export; `tools/test/imports.test.ts` enforces it) | `player/src/stage/CLAUDE.md` |
| Parts library, source models | `tools/assets/`, `assets-src/` (CC BY; `overview.md` has the owner's notes on each) | `tools/assets/CLAUDE.md` |
| Publishing the test build | `dist/` | `docs/sharing.md` |

- **Generated, never edited by hand:** `build/` (git-ignored), `reviews/` (committed; everything but `ledger.yaml`), `player/public/parts/`, `player/src/stage/mounts.ts`, `player/src/stage/rd-rig.ts`.
- `reviews/ledger.yaml`: review sign-offs (created by the first sign); only a mechanic approves, agents sign as `agent`, which never counts. `scratch/`: git-ignored, yours (`npm run clean` empties it). `legacy/`: the old prototype, reference only, never imported.

## Commands

`npm run check` (validate, expand, simulate, write `reviews/` and `build/`; must pass before a task is done; errors print `ERROR <file>:<line> | <id> | <rule> | <message>`, fix them from the message), `npm test` (build tool and player tests, about 13 s; all of it, in the `verify` skill, before a pull request), `npm run typecheck`, `npm run dev` / `npm run build` (run the app / static build in `dist/`; both run the check themselves, no `npm run check` first), `npm run clean`. By area: `walk`, `review` in the `change-content` skill; `test:e2e`, `shots` in `player/CLAUDE.md`; `parts*` in `tools/assets/CLAUDE.md`.

While you work, run only the tests a change touches: `npm test -- --changed` runs the test files that import a file changed since the last commit; `npm test -- <part of a path>` runs matching files (`npm test -- stage/steer`); `npm test -- --project 3d` runs `player/test/stage/`, `--project logic` everything else. Tests run the check in memory on `content/` and `profiles/`, so `--changed` misses a content change: after one, run `--project logic`.

## Tools that already exist

Look first, then write. These needs came up again and again:

| You need | Use |
| --- | --- |
| anything about a source model: node names, sizes, pictures, measured axes and mounts, parts out of the hardtail STEP | `tools/assets/explore/`, `tools/assets/measure/` (listed in `tools/assets/CLAUDE.md`) |
| to prove a 3D refactor changed nothing | `tools/stage-digest.ts` (`--clips` for the animations) |
| to prove a refactor of core or content changed no screen, or see which | `tools/journey-digest.ts` (every screen of every profile journey and flow variant; `--diff`) |
| several 3D views on one page | one shared `StageRenderer` (`player/src/stage/renderer.ts`); example: `player/stage-dev.html` |
| pictures of the running app | `npm run shots` (3D views), `npm run test:e2e` (a few screens, 3D) |
| a content path as the user sees it | `npm run walk` |
| to hand in a task: rebase, verify, push, the pull request and its report | `pull-request` skill |
| to have a plan challenged before a bigger task, then shown to the owner | `challenge-plan` skill (spawns the `plan-challenger` agent in `.claude/agents/`) |

A probe you need only once goes in `scratch/`. One you needed twice gets a header comment (what it does, how to call it) and moves into the tool folder above, or is deleted.

## Docs

| File | What it holds |
| --- | --- |
| `docs/requests.md` | what the schema cannot express yet, and what slows agents down |
| `docs/sharing.md` | publishing the test build, how testers send feedback |
| `docs/architecture/content-model.md` | the shared words, and how a flow runs (the owner's rules) |
| `content/review/<job>.md` | doubts about mechanics, for a mechanic |
| `docs/ideas/review-grid.md` | the review grid (part 1b): ideas worked out but not built, their pros and cons, the owner's answers so far |
