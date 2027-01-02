# Writing content: guide for agents

Read first: `docs/architecture/content-model.md` (the words, and how a flow runs). A job file's header comment holds what is special about that job. Every field is in `schema/`; the golden example (`diagnoses/gears-shift-badly.yaml`, `jobs/adjust-rear-shifting.yaml`) shows how they are used. Copy its patterns, not its mechanics: they are unverified. How to change, check and read content: the `change-content` skill.

## Texts

- English, short, plain words, one action per step, easy to translate into German.
- Name the part and say where it is: "the small screw marked L on the back of the derailleur".
- **Turning: say which way.** "Turn the screw marked L clockwise a quarter turn." Never "screw in", "screw out", "tighten" or "loosen" on their own. Clockwise is seen looking at the screw head; where that is unclear (a barrel adjuster), say where to look from. The animation's `direction` uses the same words.
- **In a job with a `part`, a turn names the fault it cures** (`fixes`, on the button or the action card; the faults are in `controls.yaml`). Its `text` or `block` and each caption then name that fault's direction once, and the text holds the row's `say`. A direction stands nowhere else on the card, also not in `why` and `how`; undoing reads "turn it back the same amount". The same holds for the answers of a small question, and for cards only an answer leads to; `details` and a card with `turn.back` may leave the direction out; `endings` and the text of `chain_off` name none. A clip that turns a control is written as `motion: rotate` with a direction (rule `turn-direction`). The check cannot tell whether a label describes its fault, nor find a turn told without a direction, a fault or an animation: read for both.
- **An answer can do more than show a text:** `turn`, `go`, a small `question`, `end`; on a card `twice` and a counting `turn` (each explained in `schema/`; all used in `tools/test/turn-job.ts`). A fact read only by cards an answer leads to is not asked; read it on the main line too. `chain_off` and `chain_moves` have no screen: do not use them.
- Buttons describe what the user sees ("The chain rattles on the largest sprocket"), never a judgement ("L limit too tight"). At most three per screen.
- **One button per result.** Count what happens next, not the symptoms: two problems with the same fix or exit share one button; split only where the fix, the exit or its severity differs. One button is fine; word it as the answer to the question ("Does it go further in?" / "Yes, past the largest sprocket"). Rule `same-outcome`.
- **Answers are the exception** (example `check-high-limit`). The `text` states the goal ("… should be in line with the smallest sprocket."); `question` ("Not in line?") is the label of the chip that opens the buttons, which are only the problems; keep it short. Each says briefly what goes wrong and what to do (its text replaces the step text when picked), with a `solution` that loops in 3D. No "all good" button: swiping on means it. A tutorial can be swiped from start to end: a step with a block or exit button needs `question`, and an inspection a tutorial calls needs `default` and `question` (rule `tutorial-swipe`); in tutorials the default state has no button and swiping on takes it; leave it out of a profile's `tutorial_sees`.
- **A tutorial learns no facts about the bike:** something about the bike its steps need is a fact with a question, asked in the facts phase (example `drive.barrel_adjuster`).
- **Help texts:** every card and check has `why` and `how` for its help icon. The `text` stays as plain as possible; `why` says why it is done and what goes wrong without it, `how` gives more detail on doing it or telling the answers apart, never a repeat of the text. The app adds the last line (ask the assistant); do not write it. A check done while riding has `ride: true`.
- **Warnings** go in the step text, only when they are about safety or a very common mistake. A wrong screwdriver size does not qualify.
- Facts that are only nice to know appear in text only when known: `{fact.key|fallback wording}` or `details`.
- **Missing data never blocks the user:** ask one simple question or use wording that is right for every bike.
- **A shop is a normal outcome** at any point, never a failure; word shop exits that way.

## Questions (facts)

- Ask by the part's name and offer the types the user can see: "Which gears does your bike have?" with "Chain and derailleur" and "Hub gear". Put how to tell the answers apart in the fact's `help: { en, de }`, not in the question; the app adds the assistant line.
- **A system only some bikes have** (example `suspension`): `when` reads one fact, `add` holds the texts of the offer "What else does it have?" and of the remove button, and `without` the value that takes it away. A fact may be in two systems only when no bike can show both, also while the value is not known (rule `system-once`; example `frame.fork_model`).
- Ask only what changes the steps. A fact read by a condition must have a question, unless it is `ask: never` (a beginner cannot tell; it comes only from the bike's data).
- **You order the questions:** each flow lists its facts in `questions`, in the order the user meets them; the app never reorders. Rule `questions-list`: every fact the flow can ask, and only those.
- **3D on a question** (example `drive.barrel_adjuster`): a fact found by looking may carry the card's 3D fields, checked like a card's. List it after every plain question (rule `questions-3d-last`). `allow_unknown: false` leaves out "I'll check later" (enum and boolean facts; the barrel question offers only its places); help and assistant are then the way on.
- Every fact has a short `label` for the bike page. The page shows only the facts in a system, and the geometry facts; one that should be seen there goes into a system. Number facts get `unit`, and `min` and `max` (plausible values, not safety values; a user's geometry number outside them is kept, with a warning) or a fixed `values` list. A geometry fact with a scale explains itself in `measure` (what the rider feels, where it is measured, the ends of the scale); the order in `facts.yaml` is the order of its pages.

## Bike models and components

- `models.yaml`, `components.yaml` and `derailleurs/` hold real products, a small hand-made selection until a real database exists. Every value has a published source, named in a comment above the bike; one without a source is left out, never guessed or taken from memory. Check that a source's numbers fit together (chainstay, reach, wheelbase) before you copy them. Tests that need particular bikes use the made-up ones in `tools/test/catalog/`.
- They give only categories and counts (cable or electronic, 11 speeds, rim or disc), never safety values or which parts fit together (rule `catalog-fact`).
- Keep a model's facts and its components' facts in agreement: a value they give differently stays open (not known) on every bike of that model.
- Rear derailleurs: one entry per code in `derailleurs/`, its source a maker's manual (`manuals.yaml`). One code whose steps differ leaves its family (`families.yaml`). Whether a job covers a family, and where each manual says what its cards say, stands in `coverage/<job>.yaml`, never in the job; changing a card's words makes its verdicts stale (warning). The words of the finder are in `part-words.yaml`. Each file's header says how to fill it.
- A new slot is a text fact listed in one system's `parts` (`facts.yaml`); a component names that slot.

## Tools

- List a tool on a step only when its text uses it (the build checks the name or a word in its `mentions`). Nothing "just in case".
- Three tiers. `required`: the step cannot be done without it. `one_of`: a tool set (`tool_sets`) when the bike needs only one of several tools, depending on its part; an option's `when` reads an `ask: never` fact, and `tell_apart` says how to choose. `helpful`: the text mentions it as an aid.
- No "do not use" lists. A real danger goes into the step text as a warning.

## 3D view

3D names, their texts and clips: `player/src/stage/CLAUDE.md`.

- `focus` lists the small parts the step marks in colour; `show` lists the parts drawn plain; the 3D view hides every other part completely (no grey). A node goes in one list only (the check rejects both). `show: [bike]` draws the whole bike (not the work stand clamp); `drivetrain` and `rear_end` are groups. A step without `show` keeps the old 3D look until it gets one.
- Use only names the 3D view has built (no planned names, no "3D view not ready"); any other name is an error. A card that needs a part not built yet waits until it is built: name it in `docs/requests.md`.
- A state label's `scene` (`states.yaml`): `pose` (`stand`, `hung`, `upside_down`) and `hides` (nodes not drawn); rules `unknown-pose`, `unknown-node`.
- **Front and rear:** in a flow with a position, write a 3D name once with `<pos>` (`<pos>_wheel`, also in `view`, an animation, a solution or a state label's `hides`); the app fills in the run's position. The check wants the name for every position of `POSITIONS`.

## Safety

- A safety value you do not have: send the user to the part or its manual, or use a placeholder in angle brackets with an entry in `review/<job>.md`.
- `block` and `exit: { kind: unsafe }` only in safety checks and inspection calls.
- Any exit (unsafe, not_covered, not_needed, shop_only) reached with something apart, or with the bike not ready to ride, names what to put back and has `show_how_from`.

## Structure

- Diagnoses and the routine check: `hands_off` inspections only, cheapest and most likely first. Hands-off means nothing is taken apart and no setting is changed; riding and shifting count as hands-off.
- **Where a finding leads is the flow's, not the check's** (example `diagnoses/gears-shift-badly.yaml`): each item lists `leads_to: { <state>: { job, urgency } }` for the states that are a finding; the good state has none. A diagnosis ends with `all_fine`. The routine check may lead to `{ diagnosis, urgency }` instead, when the cause still has to be found. Unrideable is `urgency: do_not_ride`.
- **One file per job:** `jobs/<job id>.yaml`, read top to bottom: `job` (header: covers, service, shop; with a tutorial also difficulty and choices), `flow` (the tutorial as a short outline), `cards` (the job's own, each once, in the order the flow first uses them). A job without a tutorial has only `job`. Jobs are split by mechanism, so a file stays a few hundred lines.
- **The flow:** `work` ending with the safety checks (always, after work on brakes, wheels or anything load-bearing), then `finish`. An item is a card id, `{ procedure: id }` or `{ inspect: id, outcomes }`. Where the order of work differs (by mechanism or how the bike is held), `ways` names each way with its `when` (first match wins), and a `branch` at each point where they differ lists every way's items (`[]` for none). No branch inside a branch.
- **Holding options per job:** a job offers only the ways of holding the bike that suit it, in its header, `choices: [{ hold_bike: [stand, hang, upside_down] }]` (a wheel-out job leaves out `ground`). The check walks only the offered options, so no way and no `not_covered` is needed for the others; a test bike may pick only an offered one. A plain `choices: [hold_bike]` offers every option; write the list anyway, so the choice is visible.
- Anything not covered ends in `not_covered` with a clear message that says only why (the screen offers a shop and the assistant itself). Which bikes a job covers is written once, in the job file's `covers`: its tutorial reads it before any way, a diagnosis with `covers_like: <job>`. A fact only the tutorial's cards need is read by those cards (`when` with `if_unknown: ask`; example `drive.barrel_adjuster` on `check-cable-tension`), so the tutorial asks it in its facts phase and the diagnosis never does. The ways then only split the covered bikes.
- Write each thing once. A card two jobs use, or a procedure uses, goes in `steps/` (the check rejects a job's own card anywhere else); a run used by more than one job is a procedure. Card ids differ from every inspection and procedure id. Never copy a text or a condition into a second file.
