# 3D stage: guide for agents

3D stays parametric, built from the facts and from parts of real models (owner): no ready-made close-up scenes, no in-app 3D editor. The prototype `legacy/Bikefix-garage-guide v2.html` is the visual reference; keep its look. Each file's header says what it holds and the rules it implements. Read only what you need: `library.md` (library parts), `gaps.md` (what still looks generated), `tools/assets/CLAUDE.md` (parts commands); to see and measure a change, the `check-3d` skill.

## Map

- Names content may use: `catalog/3d.ts` at the repo root (plain data, imports nothing; `NODES`, `GROUP_NODES`, `VIEWS`, `CLIPS`, `MOTIONS`, `POSES`, and `PLANNED`, the names content may use before they are built), read directly by the check and by this folder. The texts shown for a node (tag, name, other names, what it does) are not there: they are in `content/nodes.yaml` (English and German) and reach the view through the bundle, `stageContent(bundle)` (`registry.ts`) into `new ThreeStage(shared, content)`; this folder never imports core. What a state label changes (how the bike is held, which nodes are off it) is its `scene` in `content/states.yaml`, which `stageContent` hands over as `content.scenes`; `cardScene` takes that table. What a node stands for: `registry.ts` (`NODE_PARTS`, `SPLIT_PARTS`, `HELD_PARTS`, `partsOf`).
- Which bike: `spec.ts` (`bikeSpec`) -> `bike.ts` (`BikeModel`; import from here, it re-exports) with the builders `drivetrain.ts`, `derailleur.ts`, `cockpit.ts` and the helpers in `geo.ts`.
- Derailleur: `rd-rig.ts` (measured) -> `rd-kin.ts` (linkage) -> `rd-fit.ts` (fitted to a bike) -> `derailleur.ts` (meshes).
- Pure, tested in `player/test/stage/`: `visibility`, `barrel`, `pose`, `park`, `pins`, `chain`, `views` (`fitPose`).
- Tests: `player/test/stage/`, one file per topic (cards and registry, builder, chain, sprockets, geometry, barrel, anim, steer, steer-cable, parts, derailleur, library); shared helpers in `helpers.ts`. Only this folder loads the parts library. While you work: `npm test -- --project 3d`, or one file, `npm test -- stage/steer`.
- Generated, never edit by hand: `mounts.ts`, `rd-rig.ts`.
- Animations: `anim.ts` (`Frame`, the clips written as code, generic motions, `makeAnim`), `keyframes.ts` (the format of clips written as data), `clip-data.ts` (those clips).
- The view: `three-stage.ts` (`ThreeStage`: the Stage interface, DOM, tags, explore and picking, garage preview) on `view.ts` (`ViewScene`: one view's scene, camera and motion state; `step` applies a clip's frame; no WebGL, so Node can run it), `card-scene.ts` (a card to its scene, pure), `framing.ts` (the numbers `npm run shots` prints), `renderer.ts` (`StageRenderer`: WebGL and snapshots).
- What the app tells the 3D view and what a stage offers: `types.ts` (`StageView`, `Stage`; types only). This folder imports neither `core/` nor `ui/` (`tools/test/imports.test.ts`); the shared `h()` is in `player/src/dom.ts`.
- Several views on one page: `new ThreeStage(shared, content)` with one `new StageRenderer()`; each picture is copied into its view's canvas, and `dispose()` drops a view. `player/stage-dev.html` (`dev-views.ts`, which fetches `bundle.json` itself for the texts) shows two bikes this way (`?clip=<name>`); `npm run test:e2e` checks it (extras/two-views).

## Where to change what

- Shape of a part: its builder. Keep the part id; content refers to it.
- A new part content may name: add it to `NODES` in `catalog/3d.ts` and its texts to `content/nodes.yaml` (rule `node-text` fails without them; German unverified is fine, say so in the header), add `NODE_PARTS` in `registry.ts` if it groups meshes, and build it with that id. `builder.test.ts` fails until every node is built; the check reads the catalog directly, nothing to export.
- A name content needs before you have built it: list it in `PLANNED` (`catalog/3d.ts`; `nodes`, `views`, `clips`), not in `NODES`, `VIEWS` or `CLIPS` (those mean built, and `ViewName`, the stage tests and `stage-digest` rely on it). The check then accepts it and lists it per flow as a 3D to-do; `cardScene` reports it in `planned` and falls back like an unknown name (whole bike, no highlight, no animation, no console warning), and `ThreeStage` shows "3D view not ready" (`data-test="stage-not-ready"`) on that card. When you build it, move it to its built list (a node: its texts in `content/nodes.yaml` too); `anim.test.ts` ("builds no planned name") fails while a built name is still planned. A solution that names a planned name is not played, its caption shows.
- Renaming a node: in `content/` (cards, facts, `nodes.yaml`) and `catalog/3d.ts` together.
- Front and rear (owner, 2026-12-01): content writes `<pos>_wheel`; core fills in the run's position (`substNames`, `core/conditions.ts`) before a card reaches this folder, so the card-to-scene mapping only gets catalog names. A part that exists front and rear is two nodes, `front_x` and `rear_x` (`POSITIONS` in the catalog). Only `stageContent` expands a positional state label's scene once per position.
- Which bike the facts produce: `bikeSpec`. Write a new rule as a comment above it and ask the owner at the end of the session.
- Camera: `views.ts`. Holding poses: the `scene` of a state label in `content/states.yaml` says which, `pose.ts` draws each of `POSES` (plus `ground` and `parked`; a new pose: `POSES` in the catalog, `Pose`, `poseVals`, and a test in `parts.test.ts`). Look and lights: `view.ts`.
- A new clip: its name in `CLIPS` (`catalog/3d.ts`), then as data in `clip-data.ts` (below); as code in `anim.ts` only when it needs mechanics (the derailleur following the gears, a reach the links allow, a camera along the cable).
- Then the `check-3d` skill and the `verify` skill.

## A clip as data

A clip is keyframes per node, played into the `Frame` a stage applies (`keyframes.ts` holds the format, `clip-data.ts` the clips; `b-gap-adjust` and `hanger-bend` are examples). Clip data lives here, not in content: it is drawing data, typed and checked by the compiler, and content only names the clip.

- `duration` (s), `once` to stop on the last frame, `tracks`: each names `nodes` and what they do: `move` [out, up, forward] in bike units from where the part is mounted (out: away from the bike's centre plane on its own side), `lean` and `tilt` in degrees (about a named pivot `about`, else the part's centre), `fade`, `turn` (a screw or the barrel adjuster, times the card's direction), windows [from, to] for `arrow`, and [from, to, colour] for `colour`; `outline` keeps the rest pose drawn.
- Colours (owner): `good` green, `bad` red, `focus` the yellow highlight; one field, one rule: a part a clip colours is always drawn, also where the card leaves it out.
- Keys are `[time, value]`; the value eases from key to key. Never write a number that depends on the bike: name it (`der.gear` smallest, largest or middle; `der.gap` small, ok or big; a pivot in `POINTS`). A new kind of bike value: add a name in `keyframes.ts`, computed per bike.
- `unscrew` replaces fields when the card turns the other way. Values are drawing data, chosen to read on a phone, never facts about a part.
- See it: `npm run dev`, then `stage-dev.html?clip=<name>` plays it on two bikes. A port of a code clip must leave `stage-digest --clips` identical (`check-3d` skill).

## Traps

- Put new stage rules in pure modules and test them in `player/test/stage/`: `ThreeStage` needs WebGL and has no unit tests. Tests in one file run one after another, files in parallel: a test that builds many bikes goes in a small file of its own topic, or `npm test` slows down again.
- Clips own the scene (owner): only a named clip may colour a part, draw contours, set a scene, a camera or a pose (`Frame` in `anim.ts`); generic motions never do (tested).
- `Frame.moves` lists part groups: a part hung in another part's group (the derailleur's screws, pulleys and cable stop in `rear_derailleur`) moves with it; listing both moves it twice.
- `frame_dropout` and `rear_hub` are cut out of `frame` and `rear_wheel`: for the whole, use `partsOf('frame')` / `partsOf('rear_wheel')`.
- Everything that means "the" barrel adjuster (focus, tags, turns, arrow, view) goes through `barrel.ts`.
