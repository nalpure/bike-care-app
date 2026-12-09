# Player: guide for agents

The web app that plays the content bundle (Vite, TypeScript, three.js, no UI framework, no backend). The flow logic is `../core/` (`core/CLAUDE.md`); each part has its own guide: `src/engine/` (storage, bikes, notes), `src/ui/` (screens, navigation, assistant), `src/stage/` (3D view).

- Everything shown comes from the bundle (`vite.config.ts` serves the check's in-memory bundle as `/bundle.json`; nothing is read from `build/`). When it lacks something, add a request to `docs/requests.md` instead of hard-coding it. Neutral UI wording ("Which one?", "Do not ride") is fine.
- **Colours** (owner, 2026-12-07): always dark, and every colour value only in `src/palette.css` (roles such as `--panel`, `--kind`, `--bad`; `test/palette.test.ts`). The open flow's kind is `data-kind` on `<html>` and makes `--kind` its colour; outside a flow `--kind` is Care (`--care`, the app's own colour). A button in Care is never a solid fill (owner, 2026-12-08): add it to the "Care buttons" rule in `src/styles.css`.
- `npm run dev` keeps the last good bundle when the content has errors and shows them in the terminal and the browser overlay; `npm run check` is not needed for the app.
## Developer tools

`DEV` (`src/ui/dev.ts`) hides every one: true while the page address has `?dev`, not remembered. Now: "Copy link" in the top bar of the journey screens, copying the link of the screen you are on (`#r=...`, no `?dev` in it); open it in any tab and the same screen shows, read-only. For bug reports and agents; every tester's note stores the same link (`src/engine/CLAUDE.md`, Notes).

## Known gaps

- Shop search and the Shop tab are placeholders by design. The assistant panel only shows the context it would receive.
- Question pictures are grey tiles until R-03.
- Service intervals are unverified placeholders from the content; the lights only mean something once they are checked.
- The bike page's 3D preview and the garage pictures need the 3D stage; with `PlaceholderStage` they are left out.
- `npm audit` reports a ReDoS in `picomatch` (dev tools only, nothing in `dist/`).
