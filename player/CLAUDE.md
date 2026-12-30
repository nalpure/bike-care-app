# Player: guide for agents

The web app that plays the content bundle (Vite, TypeScript, three.js, no UI framework, no backend). The flow logic is `../core/` (`core/CLAUDE.md`); each part has its own guide: `src/engine/` (storage, bikes, notes), `src/ui/` (screens, navigation, assistant), `src/stage/` (3D view).

- Everything shown comes from the bundle (`vite.config.ts` serves the check's in-memory bundle as `/bundle.json`; nothing is read from `build/`). When it lacks something, add a request to `docs/requests.md` instead of hard-coding it. Neutral UI wording ("Which one?", "Do not ride") is fine.
- **Colours:** always dark, and every colour value only in `src/palette.css` (roles such as `--panel`, `--kind`, `--bad`; `test/palette.test.ts`). The open flow's kind is `data-kind` on `<html>` and makes `--kind` its colour; outside a flow `--kind` is Care (`--care`, the app's own colour). A button in Care is never a solid fill: add it to the "Care buttons" rule in `src/styles.css` (the bike page has its own sheet, `src/bike.css`).
- **Content-Security-Policy** (`public/_headers`, the test build and the browser tests; not `npm run dev`): no inline `<script>` or `<style>`, no `style=""` set as text (`setAttribute('style')`, HTML strings); set styles through `el.style`. The policy allows only the app's own origin (fonts included: `public/fonts/`, never a font host; a font's licence text goes next to its file and into the credits). A new outside source (an image host, a fetch) goes into the policy there, and the start-up journey, which fails on any request to another origin, has to learn it.
- **Browser tests** (`e2e/`) wait for what they check (`viewAfter`, `columnRests`, `standsStill` in `e2e/lib.ts`, or `page.waitForFunction`), never for a guessed time: on a busy machine, and in WebKit at about 14 frames a second, a guessed wait runs out first. A fixed time only where the time is the point (nothing may happen within it, a timing the app has), with a comment saying so. A wait for the app's own timer runs in the page (`extras/navigation`, the good answer), not across round trips from the test. An action on an element that may be gone (`locator.blur()`, `click()`) waits 30 s for it, and a `.catch` hides that: give it a `timeout` or use `evaluateAll`. The runner prints each test's time.
- A browser test sets or clears the storage on `robots.txt` (a page of the app's address without the app), then opens the app: a reload while the app still loads its 3D parts makes WebKit report the cancelled fetch as a page error.
- After `fill` on a colour input, `blur()` it, as a picker that closes does: WebKit on Windows fires `change` only then, and when the next tap does the blur, the redraw swallows that tap.
- `npm run dev` keeps the last good bundle when the content has errors and shows them in the terminal and the browser overlay; `npm run check` is not needed for the app.
## Developer tools

`DEV` (`src/ui/dev.ts`) hides every one: true while the page address has `?dev`, not remembered. Now: "Copy link" in the top bar of the journey screens, copying the link of the screen you are on (`#r=...`, no `?dev` in it); open it in any tab and the same screen shows, read-only. For bug reports and agents; every tester's note stores the same link (`src/engine/CLAUDE.md`, Notes).

## Known gaps

- Shop search and the Shop tab are placeholders by design. The assistant panel only shows the context it would receive.
- Question pictures are grey tiles until R-03.
- Service intervals are unverified placeholders from the content; the lights only mean something once they are checked.
- The bike page's picture and the garage pictures need the 3D stage; with `PlaceholderStage` they are left out, and the bike page works without.
- `npm audit` reports a ReDoS in `picomatch` (dev tools only, nothing in `dist/`); CI audits only what the app ships (`--omit=dev`).
