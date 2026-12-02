# 3D parts tools: guide for agents

Everything that turns a source 3D model into the parts the player draws. Nothing here runs at app time. The library is built from one source model, the touring bike (`assets-src/rigid-bike-touring-bike`, a glTF in metres). The other models in `assets-src/` are candidates; `assets-src/overview.md` has the owner's notes on each. Each tool file's header says how to call it. How the player uses the library: `player/src/stage/library.md`. To add a part: the `new-part` skill.

| Command | What it does |
| --- | --- |
| `npm run parts` | build the library from `library/library.yaml` and the source model into `player/public/parts/` |
| `npm run parts:check` | render every part and its source nodes as silhouettes from 6 directions, print overlap and box difference, check the budget (35k triangles, 1.5 MB); fails on a bad shape. `-- --shots` writes a PNG per part to `scratch/` |
| `npm run parts:mounts` | measure the mounting points (crank, pedals, saddle, seat collar, stem, bar, grips) on the built library; run `parts` first |
| `npm run parts:rig` | measure the derailleur rig on the source model (about 25 s); only when the derailleur pieces or their source change |

- **Source models** (owner): realistic parts come from CC BY models only; the app credits every model it uses (title, creator, link, licence, "modified"). Only the touring bike's source is committed; the others stay out of git (`.gitignore`) until they are used.
- **Check before you write.** Need a node list, a size, a view, a bounding box? Use `explore/`. Need a new measurement? Read `measure/rd.ts` first: it already finds axes, pins and pulleys. Add to these files instead of writing a new script next to them.
- **Generated files** (`mounts.ts`, `rd-rig.ts`, `player/public/parts/*`; overview.md) are regenerated, not edited: after any change to `library.yaml` run `npm run parts`, then `parts:mounts`, then `parts:rig` if the derailleur nodes changed.
- Never read a `.gltf`, `.glb` or `.bin` into context. Use the tools and print numbers.
- **The hardtail** (`assets-src/hardtail-by-fehe`) is one 398 MB STEP file, too big to convert whole; `explore/step-extract.mjs` cuts named parts out of it (its header has the call, the part-name prefixes and the findings). Only the shifter has been extracted; nothing from it is in the library, since `library.yaml` has a single `source`.
