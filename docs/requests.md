# Requests

What the schema cannot express yet, and what slows agents down and could be fixed. When to file and when to just do it: root `CLAUDE.md`. Remove an entry once it is done or the owner rejects it.

```
## R-nn Short title
- Date, by whom. Schema change: yes | no. Importance: 1 nice to have, 2 saves time now and then, 3 costs every session
- Needed for: the file and id, or the task
- Problem: what cannot be expressed, or what slowed you down
- Meanwhile: the closest allowed form, or the workaround
- Proposal:
```

## Open requests

## R-03 Pictures for question answers
- 2026-11-17, requested by the agent building the player. Schema change: yes
- Needed for: `facts.yaml` questions with `picture` (bike-categories, rear-gear-types, shifting-types)
- Problem: `picture` names a picture set, but nothing says where the images are or which image belongs to which answer.
- Meanwhile: the player shows a grey "Picture" tile next to each answer.
- Proposal: a folder `content/pictures/<set>/<value>.webp`, copied into the bundle build; the check fails when an answer of a set has no image.

## R-04 Wording for the position question and exit headings
- 2026-11-17, requested by the agent building the player. Schema change: yes
- Needed for: tutorials and diagnoses with `params: { pos: ... }`, and the four exit kinds
- Problem: the question "front or rear brake / wheel?" depends on the flow (brake or wheel) and has no text in the bundle; the exit kinds have no heading text either.
- Meanwhile: player wording "Which one?" with "Front" / "Rear", and fixed headings per exit kind.
- Proposal: `params.<name>.question: { en, de }` and `answers` per value; exit headings in a small `ui.yaml` with translations.

## R-05 What a state label changes in the 3D scene
- 2026-11-17, requested by the agent building the player. Schema change: yes
- Needed for: `content/states.yaml`, the 3D stage
- Problem: how a label holds the bike (in a stand, hanging, upside down) and which parts are off the bike while it is set ("a wheel that is out is not drawn").
- Meanwhile: the player maps the three label ids to a way of holding the bike in `player/src/stage/registry.ts` (`LABEL_SCENES`). A new label is drawn as if nothing changed, with a warning in the console.
- Proposal: an optional `scene` on each state label: `scene: { pose: stand | hung | upside_down, nodes_hidden: [front_wheel, ...] }`. The build checks the nodes against `build/3d-manifest.json`, and the manifest lists the poses the player can draw.

## R-06 Part names for the 3D view
- 2026-11-17, requested by the agent building the player. Schema change: yes
- Needed for: tapping a part on the 3D view, explore mode, the small tags on parts
- Problem: a user-facing name, other common names and a one-line description per 3D node, with translations. These are texts a reviewer should see.
- Meanwhile: the texts sit in the player's registry (`player/src/stage/registry.ts`, `NODES`), English only.
- Proposal: `content/parts.yaml` with one entry per node: `label`, `name`, `aliases`, `about`, each `{ en, de }`. The build checks that every node in the manifest has an entry, and lists each as a review card (`card:part:<node>`).

## R-07 A tap that switches the rest of a tutorial
- 2026-11-27, requested by the agent that moved the content to one file per job (sketch of the disc-pad job). Schema change: yes
- Needed for: a disc-pad tutorial's compare card (`compare-pads`): Next means "put the same pads back"; a tap on "Worn" switches the rest of the path to fitting new pads, cleaning the rotor and bedding them in.
- Problem: ways are picked before the first card, from facts and run choices. A button can only skip later plain steps, block or exit; nothing lets an answer choose which cards follow. The parts list (`job.parts`) is also shown up front, even when the same pads go back.
- Meanwhile: a run choice asked at the start ("Do you have new pads to fit?") as a way, so the user decides before seeing the pads.
- Proposal: a branch keyed by the answer of the card just before it: `- branch: { by: compare-pads, next: [...], worn: [...] }`, where `next` is the Next path and every other key a button id; the resolver (shared with the player) and the simulation enumerate each. Optional `parts` per branch.

## R-08 A job offers only the ways of holding that suit it
- 2026-11-27, requested by the agent that moved the content to one file per job (sketch of the disc-pad job). Schema change: yes
- Needed for: a disc-pad tutorial's wheel-out way (pads that come out only with the wheel out), and any job that needs the wheel off the ground.
- Problem: `choices: [hold_bike]` always offers every option, including "On its wheels". A combination that no way matches is a build error, and covers' `not_covered` would end the run with a message instead of not offering the option.
- Meanwhile: none needed yet; the sketch would give the wheel-out way only stand, hang and upside down and add a `not_covered` entry for the rest.
- Owner: accepted 2026-11-27.
- Proposal: `choices: [{ hold_bike: [stand, hang, upside_down] }]` in the job header, or a `when` per way that the choice screen reads to grey out options with a short reason.

## R-09 A digest of every journey screen
- 2026-11-29, moved from the old wishlist. Schema change: no. Importance: 2
- Needed for: proving that an engine or content refactor changes nothing the user sees
- Problem: it needed a throw-away script that drives every profile journey and diffs every `Journey.screen()`.
- Meanwhile: a script in `scratch/`.
- Proposal: `tools/journey-digest.ts` like `tools/stage-digest.ts`, reusing `core/walk.ts` (each walk step holds the whole `Screen`). The committed `reviews/journeys/` files already show a change to what reviewers read; the digest would add what they do not (progress, peeks, labels).

## R-10 Shorter screen links
- 2026-11-30, the owner, during part 2. Schema change: no. Importance: 1
- Needed for: "Copy link" and the link stored with every tester's note (`core/link.ts`)
- Problem: a link carries the whole recording (bike, facts, tools, every tap) as base64 JSON: 1,200 to 1,700 characters on the road-bike journey, long to paste into chats and bug reports.
- Meanwhile: long links; they work.
- Proposal: compress the JSON before base64 (e.g. deflate with `CompressionStream`), roughly 3 to 4 times shorter; a new link version, old links still decode.
