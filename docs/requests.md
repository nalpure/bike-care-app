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

## R-07 A tap that switches the rest of a tutorial
- 2026-11-27, requested by the agent that moved the content to one file per job (sketch of the disc-pad job). Schema change: yes
- Needed for: a disc-pad tutorial's compare card (`compare-pads`): Next means "put the same pads back"; a tap on "Worn" switches the rest of the path to fitting new pads, cleaning the rotor and bedding them in.
- Problem: ways are picked before the first card, from facts and run choices. A button can only skip later plain steps, block or exit; nothing lets an answer choose which cards follow. The parts list (`job.parts`) is also shown up front, even when the same pads go back.
- Meanwhile: a run choice asked at the start ("Do you have new pads to fit?") as a way, so the user decides before seeing the pads.
- Proposal: a branch keyed by the answer of the card just before it: `- branch: { by: compare-pads, next: [...], worn: [...] }`, where `next` is the Next path and every other key a button id; the resolver (shared with the player) and the simulation enumerate each. Optional `parts` per branch.

## R-11 A tools phase for diagnoses and the routine check
- 2026-11-30, the owner, during part D2a. Schema change: no. Importance: 1
- Needed for: "Every flow runs … tools and parts" (`docs/architecture/content-model.md`, Phases) once a check of a diagnosis or the routine check lists a tool
- Problem: only tutorials have the tools and parts screen (`Journey.toolsScreen`). Their checks are hands-off and list no tools today, so the screen would always be empty; it is to be built later.
- Meanwhile: a check's tools show only on its card (`needs`).
- Proposal: the diagnosis and the routine check merge their planned checks' tools into the same screen, shown only when the list is not empty; the tick state goes on their stage like the tutorial's `TutState.ticked`.

## R-12 A positional check id in a test bike's answers
- 2026-12-01, the agent writing the check's speed test (part 4b). Schema change: no. Importance: 2 (brake content will need it)
- Needed for: a profile journey's `sees` naming a check whose id has `<pos>` (`brake-<pos>-feel`)
- Problem: the walk wants the filled-in id (`brake-front-feel`), but the static rule in `tools/lib/refs.ts` (profile `sees`) maps only a `.front` / `.rear` suffix back to `<pos>`, so it reports `unknown-inspection` for it.
- Meanwhile: give such checks an id without `<pos>`.
- Proposal: look the id up with `posify` (`core/resolve.ts`, `-front-` -> `-<pos>-`), as the resolver does.

## R-10 Shorter screen links
- 2026-11-30, the owner, during part 2. Schema change: no. Importance: 1
- Needed for: "Copy link" and the link stored with every tester's note (`core/link.ts`)
- Problem: a link carries the whole recording (bike, facts, tools, every tap) as base64 JSON: 1,200 to 1,700 characters on the road-bike journey, long to paste into chats and bug reports.
- Meanwhile: long links; they work.
- Proposal: compress the JSON before base64 (e.g. deflate with `CompressionStream`), roughly 3 to 4 times shorter; a new link version, old links still decode.

## R-14 A tutorial question's "it is fine" answer and short problem labels
- 2026-12-09, the agent of `player/swipe-card`. Schema change: yes. Importance: 1
- Needed for: the sheet of a tutorial card's problem answers (design boards R2TutSheet, R2SimpleChip), e.g. `check-high-limit` in `adjust-rear-shifting`
- Problem: the boards undo a picked answer with "It is in line" and show a short label on the chip ("Further out") and above the fix ("Fix: further out"). A step's `question` has no wording for its good answer, and a button has only its full `label`.
- Meanwhile: the sheet says "None of these" for every question; the chip shows the button's full label and the fix is headed "Fix".
- Proposal: an optional `fine` text next to a step's `question` ("It is in line"), and an optional `short` per button ("Further out"); the app falls back to today's wording without them.


## R-15 The number of gears of a hub gear
- 2026-12-09, the agent of the bike components data model. Schema change: no (a new fact). Importance: 1
- Needed for: `content/components.yaml`, the hub gears (`enviolo-city`, `enviolo-automatiq`, and any with a fixed number of gears)
- Problem: `drive.rear_speeds` counts rear sprockets, so a hub gear (one sprocket, several gears) cannot say how many gears it has.
- Meanwhile: the hub gear components set only `drive.gear_type: hub_gear`; the count is not known to the app.
- Proposal: a detail fact `drive.hub_speeds` (number, 2 to 14) in the Gears system, or `drive.rear_speeds` redefined as gears at the rear for every gear type.

## R-16 Hide a system's value on bikes it does not apply to
- 2026-12-30, the agent that added the fork travel. Schema change: yes. Importance: 1
- Needed for: `drive.shifting` and `drive.barrel_adjuster` in Gears (`facts.yaml`)
- Problem: a part of a system can have a `when`, a value cannot, so the bike page offers the barrel adjuster on a bike with a hub gear. The ring of such a system can never fill.
- Meanwhile: it is listed there with "Add" or "Choose".
- Proposal: `values` also takes `{ fact, when }`, as `parts` does.

## R-17 Turning the cable adjuster moves the derailleur in the 3D view
- 2027-01-02, the agent that wrote the turning rules. Schema change: no. Importance: 2
- Needed for: the clip `cable-tension-shift` (`player/src/stage/anim.ts`), shown by every card that turns `barrel_adjuster`
- Problem: the adjuster and its arrow turn, but the upper wheel stays where it is and only changes its colour. So `player/test/stage/controls.test.ts` proves the direction of the turn, not that it moves the wheel the way `content/controls.yaml` says (`NOT_SHOWN`).
- Meanwhile: the three screws are proven; the adjuster's direction rests on the table and its sources.
- Proposal: the wheel starts a little beside the middle sprocket's line, out for `counterclockwise`, in for `clockwise`, and comes into line as the adjuster turns; then the three faults move from `NOT_SHOWN` to `START` in the test.
