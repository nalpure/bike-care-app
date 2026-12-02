---
name: check-3d
description: See and measure what the 3D view shows after a change to player/src/stage/ or to a card's or fact's 3D fields (focus, show, view, animation), and prove that a 3D refactor changed nothing. Prints framing numbers first; looks at 2 to 4 pictures only.
---

# Check the 3D view

Rules and traps: `player/src/stage/CLAUDE.md`.

1. **A change that must change nothing** (no shots): `npx tsx tools/stage-digest.ts scratch/digest-before.json` before the change, `... scratch/digest-after.json` after; the per-bike, per-step hashes must be identical. After a split of a part compare `geo` (a hash of every triangle per part), not `steps`. For a change to animations (`anim.ts`, the clips, `view.ts`) add `--clips` (about a minute): it plays every clip and motion and hashes the scene every 0.25 s. Then stop here.
2. **A change that should look different:** `npm run build`, then `npm run shots -- --only <bike>` for the bikes it affects (`road` walks the rear-shifting tutorial; `road-inline`: drop bar, barrel on the cable; `unknown-ground`: unknown bike answering the questions). One picture per card in `scratch/shots/slow/<bike>-<w>x<h>/NN-<card>.png`.
   - `-- --card <words>` limits it to some cards and lists the parts drawn; `-- --at <s>[,<s>]` holds the card's clip at those times for extra pictures.
   - Software WebGL draws few pictures a second and `tick` caps its step at 0.05 s, so a camera move takes several seconds; `shots` waits until `framing()` stops changing. Never use a fixed wait.
3. **Judge from the numbers first.** Per card it prints how far the drawn parts sit from each edge of the view (`ThreeStage.framing()`) and how much of each marked part is in sight (`seen`; a box cannot tell a part hidden behind another). The card is held (`holdClip(0)`), so two runs print the same numbers and before and after can be compared exactly.
4. **Look at 2 to 4 pictures:** the views you changed, both orientations where layout matters. The owner clicks through the rest.
5. Then the `verify` skill; its `npm run clean` removes the pictures.
