# Map of the repo

Where things are and which guide to load. How an area works is in that area's `CLAUDE.md`; the shared words and how a flow runs are in `content-model.md`.

```
content/ profiles/ schema/ ─► the check (tools/lib/run.ts) ─► bundle (in memory) ─► player/
catalog/3d.ts (3D names) ──► read directly by the check and the 3D view
catalog/icons.ts (tool icons) ► read directly by the check and the tools screen
catalog/part-drawings.ts ────► read directly by the finder's screens
core/ (flow logic) ─────────► run by the check's walks and by the app
assets-src/ ─► npm run parts ─► player/public/parts/ ─► player/src/stage/
```

## Areas

| Area | Folders | Guide |
| --- | --- | --- |
| Content: tutorials, diagnoses, the routine check, facts, cards, checks | `content/`, `profiles/` (test bikes), `schema/` | `content/CLAUDE.md` |
| Build tool and its rules | `tools/` | `tools/CLAUDE.md` |
| Core: flow logic shared by build and app | `core/` | `core/CLAUDE.md` |
| App: screens, navigation, storage | `player/` (`src/engine/`, `src/ui/`, `test/`, `e2e/`) | `player/CLAUDE.md`, then `src/engine/` or `src/ui/` |
| 3D view and the 3D names content may use | `player/src/stage/`, `catalog/3d.ts` | `player/src/stage/CLAUDE.md` |
| Parts library, source models | `tools/assets/`, `assets-src/` | `tools/assets/CLAUDE.md` |
| Publishing the test build | `dist/` | `docs/sharing.md` |

- **Generated, never edited by hand:** `build/` (git-ignored), `player/public/parts/`, `player/src/stage/mounts.ts`, `player/src/stage/rd-rig.ts`.
- `scratch/`: git-ignored, yours (`npm run clean` empties it).

## Commands

`npm run check` (must pass before a task is done), `npm test` (all tests; the `verify` skill says how to run fewer), `npm run typecheck`, `npm run dev` / `npm run build` (run the app / static build in `dist/`; both run the check themselves), `npm run clean`. By area: `walk`, `read` in the `change-content` skill; `test:e2e`, `shots` in the `verify` and `check-3d` skills; `parts*` in `tools/assets/CLAUDE.md`.

## Tools that already exist

Look first, then write.

| You need | Use |
| --- | --- |
| anything about a source model: node names, sizes, pictures, measured axes and mounts | `tools/assets/explore/`, `tools/assets/measure/` |
| to prove a 3D refactor changed nothing | `tools/stage-digest.ts` (`--clips` for the animations) |
| to prove a refactor of core or content changed no screen, or see which | `tools/journey-digest.ts` (`--diff`) |
| several 3D views on one page | one shared `StageRenderer`; example `player/stage-dev.html` |
| pictures of the running app | `npm run shots` (3D views), `npm run test:e2e` |
| a GIF of the running app (the README demo) | `npm run demo:gif`; how to add a demo: header of `tools/demo-gif.ts` |
| a content path as the user sees it | `npm run walk` |
| a whole flow read once, every card in full | `npm run read` (`build/read/<flow>.md`) |
| whether the links to the makers' manuals still answer (online, minutes) | `npm run links` |
| to hand in a task | `pull-request` skill |
| to have a plan challenged before a bigger task | `challenge-plan` skill (spawns the `plan-challenger` agent) |
| a task for an agent in another session | `brief` skill |

A probe you need only once goes in `scratch/`. One you needed twice gets a header comment (what it does, how to call it) and moves into the tool folder above, or is deleted.

## Docs

| File | What it holds |
| --- | --- |
| `docs/requests.md` | what the schema cannot express yet, and what slows agents down |
| `docs/sharing.md` | publishing the test build, how testers send feedback |
| `docs/architecture/content-model.md` | the shared words, and how each kind of flow runs |
| `content/review/<job>.md` | doubts about mechanics, for a mechanic |
| `docs/ideas/review-grid.md` | the review system, removed 2026-12-01; restore from tag `archive/review-system` |
