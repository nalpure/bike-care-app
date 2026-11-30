# 3D stage: guide for agents

3D stays parametric, built from the facts and from parts of real models (owner): no ready-made close-up scenes, no in-app 3D editor. The prototype `legacy/Bikefix-garage-guide v2.html` is the visual reference; keep its look. Each file's header says what it holds and the rules it implements. Read only what you need: `library.md` (library parts), `gaps.md` (what still looks generated), `tools/assets/CLAUDE.md` (parts commands); to see and measure a change, the `check-3d` skill.

## Map

- Names content may use: `registry.ts` (pure data; `NODES`, views, clips, state labels).
- Which bike: `spec.ts` (`bikeSpec`) -> `bike.ts` (`BikeModel`; import from here, it re-exports) with the builders `drivetrain.ts`, `derailleur.ts`, `cockpit.ts` and the helpers in `geo.ts`.
- Derailleur: `rd-rig.ts` (measured) -> `rd-kin.ts` (linkage) -> `rd-fit.ts` (fitted to a bike) -> `derailleur.ts` (meshes).
- Pure, tested in `player/test/stage/`: `visibility`, `barrel`, `pose`, `park`, `pins`, `chain`, `views` (`fitPose`).
- Tests: `player/test/stage/`, one file per topic (cards and registry, builder, chain, sprockets, geometry, barrel, anim, steer, steer-cable, parts, derailleur, library); shared helpers in `helpers.ts`. Only this folder loads the parts library. While you work: `npm test -- --project 3d`, or one file, `npm test -- stage/steer`.
- Generated, never edit by hand: `mounts.ts`, `rd-rig.ts`.
- The view: `three-stage.ts` (`ThreeStage`: the Stage interface, DOM, tags, explore and picking, garage preview) on `view.ts` (`ViewScene`: one view's scene, camera and motion state; `step` applies a clip's frame; no WebGL, so Node can run it), `card-scene.ts` (a card to its scene, pure), `framing.ts` (the numbers `npm run shots` prints), `renderer.ts` (`StageRenderer`: WebGL and snapshots).
- Several views on one page: `new ThreeStage(shared)` with one `new StageRenderer()`; each picture is copied into its view's canvas, and `dispose()` drops a view. `player/stage-dev.html` (`dev-views.ts`) shows two bikes this way (`?clip=<name>`); `npm run test:e2e` checks it (extras/two-views).

## Where to change what

- Shape of a part: its builder. Keep the part id; content refers to it.
- A new part content may name: add it to `NODES` (and `NODE_PARTS` if it groups meshes) and build it with that id. `builder.test.ts` fails until every node is built, `cards.test.ts` until the manifest matches.
- Renaming a node: in `content/` and `registry.ts` together.
- Which bike the facts produce: `bikeSpec`. Write a new rule as a comment above it and ask the owner at the end of the session.
- Camera: `views.ts`. Holding poses: `LABEL_SCENES` and `pose.ts`. Look and lights: `three-stage.ts`.
- Then the `check-3d` skill and the `verify` skill.

## Traps

- Put new stage rules in pure modules and test them in `player/test/stage/`: `ThreeStage` needs WebGL and has no unit tests. Tests in one file run one after another, files in parallel: a test that builds many bikes goes in a small file of its own topic, or `npm test` slows down again.
- Clips own the scene (owner): only a named clip may mark a part red or draw contours, set a scene, a camera or a pose (`Frame` in `anim.ts`); generic motions never do (tested).
- `frame_dropout` and `rear_hub` are cut out of `frame` and `rear_wheel`: for the whole, use `partsOf('frame')` / `partsOf('rear_wheel')`.
- Everything that means "the" barrel adjuster (focus, tags, turns, arrow, view) goes through `barrel.ts`.
