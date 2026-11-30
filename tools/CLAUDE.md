# Build tool: guide for agents

Read first: `docs/architecture/content-model.md` (the words and how they fit). Every rule the check enforces and its one-line meaning is in `lib/rules.ts`; `build/report.md` lists each with its result; the reasons behind them are in `content/CLAUDE.md`.

`npm run check` runs `tools/check.ts`, which runs `lib/run.ts` in four stages. A stage runs only when the stages before it found no errors.

| Stage | Files |
| --- | --- |
| 1 Load and schema | `lib/content.ts` (also takes the 3D names from `catalog/3d.ts`), `lib/jobfile.ts` (a job file into the job, a tutorial with one case per way, and steps), `lib/schema.ts`, `lib/yamlfile.ts` (YAML 1.2, keeps lines for errors) |
| 2 References and static rules | `lib/refs.ts` |
| 3 Expand, simulate, coverage, profile journeys | `lib/expand.ts`, `core/resolve.ts`, `lib/flows.ts`, `lib/journey-file.ts` (walks each profile journey with `core/walk.ts`, raises the profile rules from the walk, renders `reviews/journeys/`) |
| 4 Output | `lib/output.ts`, `lib/render.ts` (what reviewers read), `lib/review.ts` (review units, hashes, ledger), `lib/bundle.ts` |

- **Shared with the player:** `core/` (conditions, resolver, `Content`, `Journey`, garage, links), of which `lib/` uses the conditions, the resolver and the walker (with `Content` and `Journey` under it) and the app all of it. It is dependency-free and works on bundle data, and `tools/test/imports.test.ts` keeps it that way and says who may import what. Change it only with the player in mind (`core/CLAUDE.md`), and run `npm test` (the player tests use it).
- **Job files are expanded at load time** (`lib/jobfile.ts`), so everything after stage 1 sees the old shapes: a tutorial, its cases (one per way, named after it) and steps. The tutorial and cases are views of the job file (`YamlFile.toDoc` maps their paths into it): always get lines through `lineAt(file, path)`, never from `file.doc` with their paths.
- **The journeys are walked by core** (`core/walk.ts`, the app's own logic), and the committed `reviews/journeys/` files are the cross-check: a diff there after a change to core is a change for the user (`test/check.test.ts` fails until `npm run check` rewrites them and they are committed).
- **A new rule:** add it to `lib/rules.ts` with a one-line meaning, report it through `lib/issues.ts` in the one-line format, and add a test in `test/rules.test.ts` (rules broken on purpose; `test/check.test.ts` holds the real content, the ledger and job files). `test/helpers.ts` copies the content to a temp folder so a test can break it on purpose.
- **A schema change touches:** `schema/*.schema.json`, the content, `render.ts` (so reviewers see the new field), the bundle, and the player if it reads the field. Say any bundle change in your final message.
- **Output must stay deterministic** (no timestamps, stable order): `reviews/` is committed (the check writes everything in it except `ledger.yaml`, which it never touches); `build/` (`bundle.json`, `report.md`) is git-ignored and made on demand.


## What else is in tools/

| File | What it is |
| --- | --- |
| `check.ts`, `lib/` | the build tool above (`npm run check`) |
| `walk.ts` | render paths on demand (`npm run walk`) |
| `review.ts` | review status and sign-off (`npm run review`) |
| `stage-digest.ts` | fingerprint of the generated 3D bike (`--clips`: of every animation played on it), to prove a refactor of `player/src/stage/` changes nothing |
| `run-tests.mjs` | starts Vitest with the drive-letter fix (`npm test`) |
| `clean.mjs` | deletes `scratch/` and `dist/` (`npm run clean`) |
| `assets/` | 3D parts library and source-model tools, own guide in `assets/CLAUDE.md` |
