---
name: new-part
description: Add a real part (or a second variant of a slot) to the 3D parts library, from source node to placed, measured and checked in the player. Use when the task is "use this model's part X in the 3D bike".
---

# Add a part to the 3D library

Read `player/src/stage/library.md` (library space, API, library vs generated) and `tools/assets/CLAUDE.md` (commands, rules) first. Find nodes with `tools/assets/explore/`; do not read glTF files.

1. **Find the source nodes** by their original glTF names. For the hardtail, cut the part out first (`tools/assets/CLAUDE.md`, The hardtail). A model not yet under `models:` in `library.yaml` needs its credit and the owner's okay on its usage rights first; its parts are fitted beside the touring grips, or, the fork, onto the steering axis; a part that sits anywhere else needs a new kind of fit: ask the owner.
2. **`tools/assets/library/library.yaml`:** add the part (`nodes`, `drop` materials, `front` if it is steered in the source, triangle share; for a further model under its `models:` entry with `side`) and its name to `LIB_NAMES` in `player/src/stage/library.ts`.
3. **`npm run parts`**, then **`npm run parts:check`**: overlap at least 0.97 and a box within 0.5 mm of the source from 6 directions, library within budget. Fix the yaml until it passes; do not loosen the check.
4. **Mounting point**, if the part attaches to something: add it to `tools/assets/measure/mounts.ts`, run `npm run parts:mounts`.
5. **Build it in the player** under its registry node, in the builder of its area (`bike.ts`, `drivetrain.ts`, `derailleur.ts`, `cockpit.ts`); names, and whether its shape is made once (`once`): stage guide, "What a new part costs".
6. **A second variant** of a slot (clipless pedals next to flat ones): new pieces under new names in the yaml and `LIB_NAMES`, measure its mount the same way, choose between variants in `bikeSpec` (`spec.ts`) from a fact. Delete the old or generated shape the new one replaces; never keep two drawings for one case.
7. **Test:** add a placement check to `player/test/stage/parts.test.ts`.
8. **Credit:** a model without a `credit.txt` or with open usage rights ships nothing; ask the owner at the end of the session.
9. The `check-3d` skill, which ends with `verify`.
