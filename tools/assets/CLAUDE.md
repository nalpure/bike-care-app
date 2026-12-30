# 3D parts tools: guide for agents

Everything that turns a source 3D model into the parts the player draws. Nothing here runs at app time. The library is built from the touring bike (`assets-src/rigid-bike-touring-bike`, a glTF in metres), whose parts stay where they sit on it, and from further models under `models:` in `library.yaml` (now the hardtail's brake levers, trigger shifter and fork), whose parts are fitted beside the touring grips or, the fork, onto the steering axis (the yaml's header says how). The other models in `assets-src/` are candidates; `assets-src/overview.md` has notes on each. Each tool file's header says how to call it. How the player uses the library: `player/src/stage/library.md`. To add a part: the `new-part` skill.

| Command | What it does |
| --- | --- |
| `npm run parts` | build the library from `library/library.yaml` and the source model into `player/public/parts/` |
| `npm run parts:check` | render every part and its source nodes as silhouettes from 6 directions, print overlap and box difference, check the budget (90k triangles, 1.5 MB); fails on a bad shape. `-- --shots` writes a PNG per part to `scratch/parts-check/` |
| `npm run parts:mounts` | measure the mounting points (crank, pedals, saddle, seat collar, stem, bar, grips, the real levers' clamps) on the built library, and the real shifter's cable knob and the fork on their sources; run `parts` first |
| `npm run parts:rig` | measure the derailleur rig on the source model (about 25 s); only when the derailleur pieces or their source change |

- **Source models:** realistic parts come from CC BY models, or from a model whose creator gave written permission (the hardtail); the app credits every model it uses (title, creator, link, licence or permission, "modified"; each model's `credit.txt`). A model stays out of git (`.gitignore`) until it is used; of a huge one only the parts cut out for the library are committed.
- **The budget** (90k triangles in the library) is a guard for the library alone (a bike draws only the parts it has); the real limit for a phone is the whole bike's, 150k, in `player/test/stage/parts.test.ts`. The touring grips (about 5.8k of it) are not drawn (`library.md`); they are measured and are the fit's targets.
- **Check before you write.** Need a node list, a size, a view, a bounding box? Use `explore/`. Need a new measurement? Read `measure/rd.ts` first: it already finds axes, pins and pulleys. Add to these files instead of writing a new script next to them.
- **Generated files** (`mounts.ts`, `rd-rig.ts`, `player/public/parts/*`; overview.md) are regenerated, not edited: after any change to `library.yaml` run `npm run parts`, then `parts:mounts`, then `parts:rig` if the derailleur nodes changed.
- Never read a `.gltf`, `.glb` or `.bin` into context. Use the tools and print numbers.
- **The hardtail** (`assets-src/hardtail-by-fehe`) is one 398 MB STEP file (not committed), too big to convert whole; `explore/step-extract.mjs` cuts named assemblies out of it and `explore/visible.mjs` leaves out the parts hidden inside them. Their headers have the calls that made the committed `source/cockpit.glb` and `source/fork.glb`, the part names and the findings. A new hardtail part: add its assembly to that call, make the file again, check that the parts already in the library come out the same.
