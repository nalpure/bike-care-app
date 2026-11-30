---
name: check-3d
description: See and measure what the 3D view shows after a change to player/src/stage/ or to a card's or fact's 3D fields (focus, show, view, animation), and prove that a 3D refactor changed nothing. Prints framing numbers first; looks at 2 to 4 pictures only.
---

# Check the 3D view

How the stage works is in `player/src/stage/CLAUDE.md`.

1. **A refactor that must change nothing:** `npx tsx tools/stage-digest.ts scratch/digest-before.json` before the change, `... scratch/digest-after.json` after, and compare the two files: the per-bike, per-step hashes must be identical. After a split of a part compare `geo` (a hash of every triangle per part, unchanged by a split), not `steps`. A change to the animations (`anim.ts`, the clips, `view.ts`): the same with `--clips` added (about a minute); it plays every clip and motion and hashes the scene every 0.25 s, so it also covers what the shots hold at 0 s only.
2. **Shots:** `npm run build`, then `npm run shots -- --only road`. It walks the rear-shifting tutorial and writes one picture per card to `scratch/shots/slow/<bike>-<w>x<h>/NN-<card>.png`.
   - `-- --card <words>` limits it to some cards and also lists the parts drawn.
   - `-- --at <s>[,<s>]` holds the card's clip at those times for extra pictures.
   - Other bikes: `road-inline` (drop bar, barrel on the cable), `unknown-ground` (unknown bike answering the questions).
   - Software WebGL (shots, e2e) draws few pictures a second and `tick` caps its step at 0.05 s, so a 1.5 s camera move takes several seconds there. `shots` waits until `framing()` stops changing; a fixed wait gives pictures taken mid-move.
3. **Judge from the numbers first.** Per card it prints how far the drawn parts sit from each edge of the view (`ThreeStage.framing()`) and how much of each marked part is in sight (`seen`; a box cannot tell a part hidden behind another). The card is held (`holdClip(0)`: clip at 0 s, crank, wheels, sprockets and pulleys at their start angle), so two runs print the same numbers and before and after can be compared exactly.
4. **Look at 2 to 4 pictures** to confirm: the views you changed, both orientations where layout matters. The owner clicks through the rest.
5. Then run the `verify` skill; it runs `npm run clean` at the end, which removes the pictures.
