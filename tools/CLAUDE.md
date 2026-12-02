# Build tool: guide for agents

Read first: `docs/architecture/content-model.md` (the words and how they fit). Every rule the check enforces and its one-line meaning is in `lib/rules.ts`; `build/report.md` lists each with its result; the reasons behind them are in `content/CLAUDE.md`.

`npm run check` runs `tools/check.ts`, which runs `lib/run.ts` in four stages. A stage runs only when the stages before it found no errors.

| Stage | Files |
| --- | --- |
| 1 Load and schema | `lib/content.ts` (also takes the 3D names from `catalog/3d.ts`; `content/nodes.yaml` holds their texts, tied by rule `node-text` in `lib/refs.ts`), `lib/jobfile.ts` (a job file into the job, a tutorial with one case per way, and steps), `lib/schema.ts`, `lib/yamlfile.ts` (YAML 1.2, keeps lines for errors) |
| 2 References and static rules | `lib/refs.ts` |
| 3 Expand, simulate, coverage, profile journeys | `lib/expand.ts`, `core/resolve.ts`, `lib/flows.ts`, `lib/journey-file.ts` (walks each profile journey with `core/walk.ts` and raises the profile rules from the walk; writes nothing) |
| 4 Output | `lib/todo3d.ts`, `lib/output.ts` (`build/report.md`, the bundle), `lib/render.ts` (rendering pieces, used by `npm run walk`), `lib/bundle.ts` |

- **Flow variants** (`lib/variants.ts`): every test bike x each holding option x each position of a flow, walked with default taps. The check does not run them; `journey-digest.ts` and `player/test/phases.test.ts` do.

- **Shared with the player:** `core/` (conditions, resolver, `Content`, `Journey`, garage, links), of which `lib/` uses the conditions, the resolver and the walker (with `Content` and `Journey` under it) and the app all of it. It is dependency-free and works on bundle data, and `tools/test/imports.test.ts` keeps it that way and says who may import what. Change it only with the player in mind (`core/CLAUDE.md`), and run `npm test` (the player tests use it).
- **Job files are expanded at load time** (`lib/jobfile.ts`), so everything after stage 1 sees the old shapes: a tutorial, its cases (one per way, named after it) and steps. The tutorial and cases are views of the job file (`YamlFile.toDoc` maps their paths into it): always get lines through `lineAt(file, path)`, never from `file.doc` with their paths. The header's `choices` become the tutorial's `choices` (ids) and `offers` (the options a job limits a choice to); every enumeration of a tutorial passes `t.def.offers` to `enumerate` (`lib/expand.ts`), which drops the options not offered.
- **Rules run in stages:** an error in references (stage 2) stops the walks, so a test of a profile rule needs content whose references are sound.
- **The journeys are walked by core** (`core/walk.ts`, the app's own logic) and the check writes nothing of them. The cross-check for a change to core is `tools/journey-digest.ts` (`--diff` before and after); `npm test` does not fail on its own when a journey changes, only when an ending in `test/check.test.ts` does.
- **3D to-dos:** `lib/todo3d.ts` lists, per flow (tutorial, diagnosis, routine check), the planned 3D names (`PLANNED` in `catalog/3d.ts`, kept in `c.catalog.planned`) its cards, inspections, button solutions and asked facts use; `lib/output.ts` writes them as the report's "3D to-dos" and `runCheck` adds one summary line. `unknown3d` (`lib/refs.ts`) treats a planned name as known; nothing is an error or a warning. A test declares its own names with `RunOptions.catalog` (`sandbox.run(false, { planned: { nodes: new Set(['x']) } })`).
- **Speed:** `test/speed.test.ts` runs the check on made-up brake-sized content (a job with a position, 6 facts per position, 4 ways; sizes as constants at its top) and fails when the CPU time passes `CPU_LIMIT_MS` or the path count differs from `EXPECTED_PATHS` (set both anew on purpose when you change the resolver or the sizes).
- **A new rule:** add it to `lib/rules.ts` with a one-line meaning, report it through `lib/issues.ts` in the one-line format, and add a test in `test/rules.test.ts` (rules broken on purpose; `test/check.test.ts` holds the real content and job files). `test/helpers.ts` copies the content to a temp folder so a test can break it on purpose.
- **A schema change touches:** `schema/*.schema.json`, the content, `render.ts` and `flow-file.ts` (so `npm run walk` and `npm run read` show the new field), the bundle, and the player if it reads the field. Say any bundle change in your final message.
- **Output must stay deterministic** (no timestamps, stable order): `build/` (`bundle.json`, `report.md`) is git-ignored and made on demand.


## What else is in tools/

| File | What it is |
| --- | --- |
| `check.ts`, `lib/` | the build tool above (`npm run check`) |
| `walk.ts` | render paths on demand (`npm run walk`) |
| `read.ts`, `lib/flow-file.ts` | one reading file per flow in `build/read/` (`npm run read`): the flow once, each card in full where it first appears, its branches, questions, run choices and exits. Reads the check's flows and content; a new card field needs a line in `flow-file.ts` as in `render.ts`. Restored from the review system (tag `archive/review-system`) without sign-off, hash and card links |
| `stage-digest.ts` | fingerprint of the generated 3D bike (`--clips`: of every animation played on it), to prove a refactor of `player/src/stage/` changes nothing |
| `journey-digest.ts` | every screen of every profile journey and flow variant (whole `Screen`, actions, ending), and `--diff` of two digests, to prove a refactor of `core/` or content changes nothing the user sees, and to see what a change to core does to the journeys |
| `run-tests.mjs` | starts Vitest with the drive-letter fix (`npm test`) |
| `clean.mjs` | deletes `scratch/` and `dist/` (`npm run clean`) |
| `assets/` | 3D parts library and source-model tools, own guide in `assets/CLAUDE.md` |
