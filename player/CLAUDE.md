# Player: guide for agents

The player is the web app that plays the content bundle (made by the check, `tools/lib/bundle.ts`; `player/vite.config.ts` serves it as `/bundle.json`, nothing is read from `build/`). Vite, TypeScript, three.js, no UI framework, no backend. Everything shown comes from the bundle; when it lacks something, add a request to `docs/requests.md` instead of hard-coding it. Neutral UI wording ("Which one?", "Do not ride") is fine.

The flow logic (journey state machine, resolver, `Content`, links) is `../core/`, shared with the build (`core/CLAUDE.md`). Each part of the player has its own guide that loads when you work in it: `src/engine/CLAUDE.md` (storage, bikes, notes), `src/ui/CLAUDE.md` (screens, navigation, assistant), `src/stage/CLAUDE.md` (3D view).

## Commands

Run them from the repo root; the general ones are in `docs/architecture/overview.md`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server; runs the check itself, serves the bundle from memory and rebuilds it (full page reload) when `content/`, `profiles/` or `schema/` change. On errors it keeps the last good bundle and shows them in the terminal and the browser overlay; `npm run check` is not needed for the app. `npm run build` does the same once into `dist/` |
| `npm test` | also runs `player/test/` (engine, all profile journeys) and `player/test/stage/` (3D, its own guide) |
| `npm run test:e2e` | builds the player and runs five small browser tests in headless Chromium: start-up (no console or page error), navigation, one profile journey with the 3D view (portrait and landscape; its ending is compared with the check's in-memory result), two 3D views on one renderer, opening a link. Screenshots in `scratch/shots/e2e/`. Everything else is covered by the walker tests in `npm test`. When to run it, and the flags: the `verify` skill |
| `npm run shots` | 3D screenshots with framing numbers: the `check-3d` skill |

## How it fits together

```
/bundle.json --fetch--> core/content.ts (Content: lookups, text filling)
                                   |
core/resolve.ts       ----->  core/journey.ts (Journey: state machine, no DOM) <--- engine/store.ts (localStorage)
core/conditions.ts              |  screen(): Screen  (what to show; one union type)
                                   v
                              ui/app.ts (shell, tabs, overlays) -> ui/flow.ts (journey screens, card) / ui/home.ts (home, garage list)
                                   |                                  ui/pick.ts (which bike, before a flow) / ui/bike.ts (bike page) / ui/swipe.ts
                                   |                                  ui/assistant.ts (floating button) / ui/edge.ts (edge swipe back)
                                   |  stage.show(StageView)
                                   v
                              stage/three-stage.ts (ThreeStage)  or  ui/stage.ts (PlaceholderStage); both implement stage/types.ts
```

## Developer tools

`DEV` (`src/ui/dev.ts`) is true while the page address has `?dev`; it is not remembered, so the next visit without it is a normal one. Every developer tool hides behind it and a page without `?dev` looks as before. Now: "Copy link" in the top bar of the journey screens, which copies the link of the screen you are on (`#r=...`, no `?dev` in it); open it in any tab and the same screen shows, read-only (`core/link.ts`, `App.openLink`). A link is for bug reports and for agents; without `?dev` testers see no button, but every note they write stores the link of its screen (`link`, read back by `describeLink`; see "Notes" in `src/engine/CLAUDE.md`).

**Card links** (owner, 2026-11-30): the review files (`reviews/flows/`) link every card as `http://localhost:5173/?dev#card=<flow>/<card>@<variant>[&via=<card>:<button>,...]`. `App.openLink` decodes it, walks that variant to the card through core (`walkToCard`, the walker with default taps, then the `via` taps) and opens the recording read-only like a `#r=` link; a card that cannot be reached is said so in a toast, nothing is guessed. The variants come from the bundle's `variants`, which only the dev server's bundle carries (`npm run dev`, never `npm run build`, so testers' bundles hold no test-bike data); `content_hash` is computed without them, so a `#r=` link copied on the dev server opens on the test build without the "different content" warning. Copy link and the notes still write `#r=` links.

## Other known gaps

- Shop search and the Shop tab are placeholders by design. The assistant panel only shows the context it would receive.
- Question pictures are grey tiles until R-03.
- Service intervals are unverified placeholders from the content; the lights only mean something once they are checked.
- The bike page's 3D preview and the garage pictures need the 3D stage; with `PlaceholderStage` they are left out.
- `npm audit` reports a ReDoS in `picomatch` (dev tools only, nothing in `dist/`).

Smaller choices are explained in comments where they are implemented.
