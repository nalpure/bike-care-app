# 3D stage: guide for agents

3D stays parametric, built from the facts and from parts of real models: no ready-made close-up scenes, no in-app 3D editor. The first prototype is the visual reference; keep its look. It is no longer in the repo; read it with `git show c84ee64:"legacy/Bikefix-garage-guide v2.html"`. Each file's header says what it holds and the rules it implements. Read only what you need: `library.md` (library parts), `gaps.md` (what still looks generated), `tools/assets/CLAUDE.md` (parts commands).

## 3D names (home of every fact about them)

- **The catalog** `catalog/3d.ts` (repo root, plain data, imports nothing; `tools/test/imports.test.ts` enforces it) lists every name content may use: `NODES`, `GROUP_NODES`, `VIEWS`, `CLIPS`, `MOTIONS`, `POSES` and `POSITIONS`. The check and this folder read it directly; nothing to export. These lists mean *built*, and content may name nothing else (no planned names, no "3D view not ready"; the check errors). A name the view does not have (content the check has not passed) falls back in `cardScene` to the whole bike without highlight and a console warning.
- **Texts of a node** (tag, name, other names, what it does; English and German, German unverified is fine, say so in the header) are in `content/nodes.yaml`, one entry per node (rule `node-text`). They describe the part only, never how to repair it. The app hands them over once: `new ThreeStage(shared, content.nodeTexts())` (core).
- **This folder never reads the content bundle** and never imports core or `ui/`: everything comes from the screens as plain data, the part texts once and per card the `StageView`. A state label's `scene` (`content/states.yaml`) comes as `StageView.scene` and `sceneBefore`, looked up by core (`Content.scene`); the view never sees the labels.
- **A new part content may name:** add it to `NODES` and its texts to `nodes.yaml`, add `NODE_PARTS` in `registry.ts` if it groups meshes, and build it with that id. `builder.test.ts` fails until every node is built. Keep the part id; content refers to it. Renaming a node: in `content/` (cards, facts, `nodes.yaml`) and the catalog together.
- **Front and rear:** content writes `<pos>_wheel` (`content/CLAUDE.md`); core fills in the run's position before a card or a scene reaches this folder, so the card-to-scene mapping only gets catalog names. A part that exists front and rear is two nodes, `front_x` and `rear_x` (`POSITIONS`).

## Where to change what

- Which bike the facts produce: `bikeSpec`. Write a new rule as a comment above it and ask the owner at the end of the session.
- The bike page: what it shows of each system, a tap's system and the places of the numbered dots `looks.ts`; the measures on the bike `measures.ts`; camera, drawing and touch events `bike-page.ts`; how the fingers turn, tilt, zoom and move the bike `hand.ts`. A new system in the bundle: its look in `SYSTEMS` (without one it shows the whole bike; the same look draws its picture in the sheet "What else does it have?"), and every new part needs a system (`looks.test.ts`).
- Camera of the cards: `views.ts`. Look and lights: `view.ts`. Holding poses: the `scene` of a state label says which, `pose.ts` draws each of `POSES` (plus `ground` and `parked`); a new pose: `POSES` in the catalog, `Pose`, `poseVals`, and a test in `parts.test.ts`.
- A new clip: its name in `CLIPS`, then as data in `clip-data.ts` (below); as code in `anim.ts` only when it needs mechanics (the derailleur following the gears, a reach the links allow, a camera along the cable).
- A new part from a source model: the `new-part` skill.

## What a new part costs

- **While a geometry slider moves, nothing:** the bike is not built; the line sketch (`sketch.ts`) stands in for it, drawn from the points in `BikeSpec`. The 3D bike is built once, when the finger lifts. Never build it per slider step. A new part needs no line in the sketch, unless the bike cannot be recognised without it.
- **Every other time a bike is built** (opening a bike, each picture in the garage, the finger lifting) the part is made and its outline traced. Library parts and their outlines are made once and shared. Do the same for a large generated shape with few variants (a sprocket by its teeth, a brake disc by its size): make it around its own origin and wrap it in `once` (`geo.ts`); the key names every value the shape depends on, or a bike gets another bike's part. Never for a shape that follows the geometry (tubes, stays, cables): `once` keeps every length it ever made. Small plain shapes are not worth it.
- Never change a shared shape after it is made: every bike draws it.
- A solid with smooth joints (`sculpt.ts`: the dropouts, a rigid fork's tips and crown) is worked out for every bike, 10 to 30 ms each on a laptop: use it only where tubes run into one body, in a small box. Where its shape is the same on every bike (the fork's tips), make it once and thin it out (`thinGeo`, about 50 ms, so not per bike). Join such pieces with three's `mergeGeometries`: `mergeGeo` looks for shared points and takes longer than making them.

## Proving a change

- **A change that must change nothing** (refactor, split, port): `tools/stage-digest.ts` before and after (`--clips` for animations); no screenshots. A port of a code clip must leave `--clips` identical. Steps: `check-3d` skill.
- **A change that should look different:** run the shots (`check-3d` skill) with `--only <bike>` for the bikes it affects.
- Always `npm test -- --project 3d` while you work.

## A clip as data

Keyframes per node, played into the `Frame` a stage applies (`keyframes.ts` holds the format, `clip-data.ts` the clips; `b-gap-adjust` and `hanger-bend` are examples). Clip data lives here, not in content: it is drawing data, typed and checked by the compiler, and content only names the clip.

- `duration` (s; every clip loops, there is no Replay button: a clip that plays once, `barrel-tour` and `park-at-wall` in `anim.ts`, holds `HOLD` s and eases back `BACK` s inside its duration so the restart does not jump), `tracks`: each names `nodes` and what they do: `move` [out, up, forward] in bike units from where the part is mounted (out: away from the bike's centre plane on its own side), `lean` and `tilt` in degrees (about a named pivot `about`, else the part's centre), `fade`, `turn` (a screw or the barrel adjuster, times the card's direction), windows [from, to] for `arrow`, and [from, to, colour] for `colour`; `outline` keeps the rest pose drawn.
- Colours: `bad` red, `good` and `focus` the open flow's colour (every colour is in `player/src/palette.css`, the view reads it in `setColours`; the bike itself is material, not colour); one field, one rule: a part a clip colours is always drawn, also where the card leaves it out.
- Keys are `[time, value]`; the value eases from key to key. Never write a number that depends on the bike: name it (`der.gear` smallest, largest or middle; `der.gap` small, ok or big; a pivot in `POINTS`). A new kind of bike value: add a name in `keyframes.ts`, computed per bike.
- `unscrew` replaces fields when the card turns the other way. Values are drawing data, chosen to read on a phone, never facts about a part.
- See it: `npm run dev`, then `stage-dev.html?clip=<name>` plays it on two bikes.

## Traps

- Put new stage rules in pure modules and test them in `player/test/stage/`: `ThreeStage` needs WebGL and has no unit tests. Tests in one file run one after another, files in parallel: a test that builds many bikes goes in a small file of its own topic, or `npm test` slows down again. Only this folder loads the parts library.
- The bike page draws on the cards' `ViewScene` and camera: whatever `BikePage.enter` or a frame of it changes there (lens, zoom, near and far, grid), `leave` must put back.
- Setting the canvas size empties the picture until the next frame draws: while the bike page's height glides, only its own frame does it, never the ResizeObserver.
- Clips own the scene: only a named clip may colour a part, draw contours, set a scene, a camera or a pose (`Frame` in `anim.ts`); generic motions never do (tested).
- `Frame.moves` lists part groups: a part hung in another part's group (the derailleur's screws, pulleys and cable stop in `rear_derailleur`) moves with it; listing both moves it twice.
- `frame_dropout` and `rear_hub` are cut out of `frame` and `rear_wheel`: for the whole, use `partsOf('frame')` / `partsOf('rear_wheel')`.
- Everything that means "the" barrel adjuster (focus, tags, turns, arrow, view) goes through `barrel.ts`.
- Several views on one page need one shared `StageRenderer` (`src/dev-views.ts`, `stage-dev.html`).
