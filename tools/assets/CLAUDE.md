# 3D parts tools: guide for agents

Everything that turns a source 3D model into the parts the player draws. Nothing here runs at app time. The library is built from one source model, the touring bike (`assets-src/rigid-bike-touring-bike`, a glTF in metres). The other models in `assets-src/` are candidates; `assets-src/overview.md` has the owner's notes on each.

```
tools/assets/
  library/    build the parts library and check it
    library.yaml      which source nodes make which part (data only)
    build.ts          npm run parts         -> player/public/parts/ (library.glb, library.json, CREDITS.txt)
    check.ts          npm run parts:check   compares each part with its source model; checks the size budget
    check-page.html   the page check.ts drives in headless Chromium
  measure/    measure the built library or the source, write generated code into the player
    mounts.ts         npm run parts:mounts  -> player/src/stage/mounts.ts (crank, saddle, stem, bar, grips)
    rd.ts             npm run parts:rig     -> player/src/stage/rd-rig.ts (derailleur axes, pins, pulleys)
  explore/    look at a model; each file has a header saying how to call it
    tree.mjs          node names and sizes of a glTF
    bbox.mjs          boxes (turned parts look larger than they are)
    islands.mjs       true size of each loose piece of a node
    view.html + shot.mjs   render a GLB or glTF from chosen directions to a PNG (see the shot.mjs header)
    step-extract.mjs  cut named parts out of the hardtail STEP into a small GLB (below)
    simplify.html, rig-view.html   helpers used by the scripts above
```

## Commands

| Command | What it does |
| --- | --- |
| `npm run parts` | build the library from `library.yaml` and the source model |
| `npm run parts:check` | render every part and its source nodes as silhouettes from 6 directions, print overlap and box difference, check the budget (35k triangles, 1.5 MB); fails on a bad shape. `-- --shots` writes a PNG per part to `scratch/` |
| `npm run parts:mounts` | measure the crank, pedals, saddle, seat collar, stem, bar and grips mounting points on the built library; run `parts` first |
| `npm run parts:rig` | measure the derailleur rig on the source model (about 25 s); only when the derailleur pieces or their source change |
| `npm run manifest` | write `build/3d-manifest.json` from the player's registry |

Source models (owner): realistic parts come from CC BY models only; the app credits every model it uses (title, creator, link, licence, "modified"). Only the touring bike's source is committed; the others stay out of git (`.gitignore`) until they are used. How the player uses the library (names, space, what is library and what is generated): `player/src/stage/library.md`. To add a part: the `new-part` skill.

## Rules

- **Check before you write.** Need a node list, a size, a view, a bounding box? Use `explore/`. Need a new measurement? Read `measure/rd.ts` first: it already finds axes, pins and pulleys. Add to these files instead of writing a new script next to them.
- **Generated files** (`mounts.ts`, `rd-rig.ts`, `player/public/parts/*`) are never edited by hand. After any change to `library.yaml`: `npm run parts`, then `npm run parts:mounts`, then `npm run parts:rig` if the derailleur nodes changed.
- Never read a `.gltf`, `.glb` or `.bin` into context. Use the tools above and print numbers.

## The hardtail (STEP)

`assets-src/hardtail-by-fehe` is one 398 MB STEP file, too big to convert whole; `explore/step-extract.mjs` cuts named parts out of it (how to call it, the part-name prefixes and the findings are in its header). Only the shifter has been extracted. Nothing from the hardtail is in the library: `library.yaml` has a single `source`, so a second source is not wired up.
