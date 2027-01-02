# Build tool: guide for agents

Read first: `docs/architecture/content-model.md` (the words). Every rule the check enforces and its one-line meaning is in `lib/rules.ts`; `build/report.md` lists each with its result; the reasons are in `content/CLAUDE.md`. Each file's header says what it does.

`npm run check` runs `tools/check.ts`, which runs `lib/run.ts` in four stages; a stage runs only when the stages before it found no errors:

1. Load and schema (`lib/content.ts`, `jobfile.ts`, `schema.ts`, `yamlfile.ts`).
2. References and static rules (`lib/refs.ts`; the systems, bike models and components in `lib/bike-data.ts`).
3. Expand, simulate, coverage, profile journeys (`lib/expand.ts`, `core/resolve.ts`, `lib/flows.ts`, `lib/journey-file.ts`).
4. Output (`output.ts`, `render.ts`, `bundle.ts`).

- **An error in stage 2 stops the walks**, so a test of a profile rule needs content whose references are sound.
- **Job files are expanded at load time** (`lib/jobfile.ts`), so everything after stage 1 sees the old shapes: a tutorial, its cases (one per way, named after it) and steps. The tutorial and cases are views of the job file (`YamlFile.toDoc` maps their paths into it): always get lines through `lineAt(file, path)`, never from `file.doc` with their paths. The header's `choices` become the tutorial's `choices` (ids) and `offers` (the options a job limits a choice to); every enumeration of a tutorial passes `t.def.offers` to `enumerate` (`lib/expand.ts`), which drops the options not offered.
- **Core is shared with the player:** change it only with the player in mind (`core/CLAUDE.md`). The check writes no journey files; a change to core shows in a `tools/journey-digest.ts` diff (`--diff`, before and after), not in a committed file. `npm test` does not fail on its own when a journey changes, only when an ending in `test/check.test.ts` does.
- **Flow variants** (`lib/variants.ts`: every test bike x each holding option x each position, walked with default taps) are not run by the check; `journey-digest.ts` and `player/test/phases.test.ts` run them.
- **Rules about parts** (`lib/turns.ts`, `lib/coverage.ts`, `lib/parts.ts`) apply only to jobs with a `part`; their tests use the made-up job of `test/part-job.ts`, so rewriting the real one breaks none. The `checked` day of a family is worked out (`checkVerdicts`) and put in the bundle by `bundleObject`, never written in YAML.
- **3D names:** only built names (`catalog/3d.ts`) pass `unknown3d` (`lib/refs.ts`). A test declares its own built names with `RunOptions.catalog` (`sandbox.run(false, { nodes: new Set(['x']) })`).
- **Speed:** `test/speed.test.ts` runs the check on made-up brake-sized content (sizes as constants at its top) and fails when the CPU time passes `CPU_LIMIT_MS` or the path count differs from `EXPECTED_PATHS`; set both anew on purpose when you change the resolver or the sizes.
- **A new rule:** add it to `lib/rules.ts` with a one-line meaning, report it through `lib/issues.ts`, and add a test in `test/rules.test.ts` (rules broken on purpose; `test/check.test.ts` holds the real content and job files; `test/helpers.ts` copies the content to a temp folder so a test can break it).
- **A schema change touches:** `schema/*.schema.json`, the content, `render.ts` and `flow-file.ts` (so `npm run walk` and `npm run read` show the new field), the bundle, and the player if it reads the field. Say any bundle change in your final message.
- **Output must stay deterministic** (no timestamps, stable order).
- `read.ts` was restored from the review system (tag `archive/review-system`) without sign-off, hash and card links.
