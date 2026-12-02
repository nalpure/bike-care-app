# Writing content: guide for agents

Read first: `docs/architecture/content-model.md` (the words: fact, check, card, job, flow; and how a flow runs). It and this guide win over anything in `legacy/`. A job's own rules from the owner are in its file's header comment.

Everything the user reads about repairs lives here. The schema in `schema/` defines every field; the golden example (`diagnoses/gears-shift-badly.yaml`, `jobs/adjust-rear-shifting.yaml`) shows how they are used. Copy its patterns, not its mechanics: they are unverified.

How to make a change, check it and read it as the user sees it (`walk`, `reviews/`, review units and sign-off): the `change-content` skill. This guide holds the rules.

## Texts

- English, short, plain words, one action per step, easy to translate into German.
- Name the part and say where it is: "the small screw marked L on the back of the derailleur".
- **Turning: say which way.** "Turn the screw marked L clockwise a quarter turn." Never "screw in", "screw out", "tighten" or "loosen" on their own. Clockwise is seen looking at the screw head; where that is unclear (a barrel adjuster), say where to look from. The animation's `direction` uses the same words.
- Buttons describe what the user sees ("The chain rattles on the largest sprocket"), never a judgement ("L limit too tight"). At most three per screen.
- **One button per result.** Count what happens next, not the symptoms: two problems with the same fix or the same exit share one button; split only where the fix, the exit or its severity differs. One button is fine; word it as the answer to the question ("Does it go further in?" / "Yes, past the largest sprocket"). The check's `same-outcome` rule enforces it.
- **Answers are the exception** (example `check-high-limit`). The `text` states the goal ("… should be in line with the smallest sprocket."); `question` ("Not in line?") stands above buttons that are only the problems. Each says briefly what goes wrong and what to do, with a `solution` that plays at once. No "all good" button: Next means it (the build cannot tell one, so leave it out). A tutorial can be swiped from start to end (owner, 2026-11-30): a step with a block or exit button needs `question`, and an inspection a tutorial calls needs `default` and `question` (rule `tutorial-swipe`); in tutorials the default state has no button and Next takes it; leave it out of a profile's `tutorial_sees`.
- **A tutorial learns no facts about the bike** (`content-model.md`): something about the bike its steps need is a fact with a question, asked in the facts phase (example `drive.barrel_adjuster`).
- **Help texts** (owner, 2026-11-30): every card and check has `why` and `how` for its help icon. The `text` stays as plain as possible; `why` says why it is done and what goes wrong without it, `how` gives more detail on doing it or telling the answers apart, never a repeat of the text. The app adds the last line (ask the assistant); do not write it. A check done while riding has `ride: true`.
- **Warnings** go in the step text, and only when they are about safety or a very common mistake. A wrong screwdriver size does not qualify.
- Facts that are only nice to know appear in text only when known: `{fact.key|fallback wording}` or `details`.
- **Missing data never blocks the user:** ask one simple question or use wording that is right for every bike.
- **A shop is a normal outcome** at any point, never a failure; word shop exits that way.

## Questions (facts)

- Ask by the part's name and offer the types the user can see: "Which gears does your bike have?" with "Chain and derailleur" and "Hub gear". Put the longer explanation, how to tell the answers apart, in the fact's `help: { en, de }`, not in the question. The app adds a last line pointing to the assistant; do not write it.
- Ask only what changes the steps. A fact read by a condition must have a question, unless it is `ask: never`: a beginner cannot tell, so it comes only from the bike's data.
- **You order the questions:** each flow lists its facts in `questions` (the job file's `flow`, the diagnosis, the routine check), in the order the user meets them; the app does not reorder them and asks a fact only while a path still ahead reads it. The check (`questions-list`) wants every fact the flow can ask, and only those.
- **3D on a question** (example `drive.barrel_adjuster`): a fact found by looking may carry the card's 3D fields (`focus`, `show`, `view`, `animation`), checked like a card's. List it after every plain question of the flow (rule `questions-3d-last`). `allow_unknown: false` leaves out "I'll check later" (enum and boolean facts; the barrel question offers only its places, owner 2026-11-27); the help and the assistant are then the way on. Any unknown answer is never stored.
- Every fact has a short `label` for the bike sheet ("Gears", "Rear derailleur"). Its group is the key before the first dot and needs an entry in `fact_groups`. Number facts get `unit`, and `min` and `max` (plausible values, not safety values) or a fixed `values` list.

## Tools

- List a tool on a step only when the step's text uses it. Nothing goes on the list "just in case".
- Three tiers. `required`: the step cannot be done without it. `one_of`: a tool set (`tool_sets` in `tools.yaml`) when the bike needs only one of several tools, depending on its part; an option's `when` reads an `ask: never` fact, and the set's `tell_apart` says how to choose. `helpful`: the text mentions it as an aid.
- The build checks that the text names each listed tool, by its name or a word in its `mentions`.
- No "do not use" lists. A real danger goes into the step text as a warning (see Texts).

## 3D view

- A state label's `scene` in `states.yaml` says what the 3D view does while it is set: `pose` (how the bike is held: `stand`, `hung`, `upside_down`) and `hides` (nodes off the bike, not drawn); rules `unknown-pose`, `unknown-node`. A label without `scene` changes nothing.
- The texts shown when a part is tapped or tagged are in `nodes.yaml` (one entry per node of `catalog/3d.ts`, English and German, reviewed as `sheet:node:<id>`); a new node needs its entry (rule `node-text`). They describe the part only, never how to repair it.
- `focus` lists the small parts the step marks in colour; `show` lists the parts drawn plain; the 3D view hides every other part completely (no grey). A node goes in one list only, and the check rejects both. `show: [bike]` draws the whole bike (every part, not the work stand clamp); `drivetrain` and `rear_end` are groups. `show` is optional; a step without it keeps the old 3D look until it gets one.
- **A 3D name not built yet** may be used when `catalog/3d.ts` lists it in `PLANNED` (3D work adds it there; a node planned needs no entry in `nodes.yaml` yet). The check accepts it and lists it per flow under "3D to-dos" in `build/report.md` (not an error); the 3D view shows "3D view not ready" on such a card. A name neither built nor planned is still an error. Never invent a name just to use it: ask for it to be planned.
- **Front and rear** (owner, 2026-12-01): in a flow with a position, write a 3D name once with `<pos>` (`<pos>_wheel`, also in `view`, an animation, a solution or a state label's `hides`); the app fills in the run's position. The check wants the name for every position of `POSITIONS` in `catalog/3d.ts` (`front_wheel` and `rear_wheel`).

## Safety

- A safety value you do not have (root `CLAUDE.md`): send the user to the part or its manual, or use a placeholder in angle brackets with an entry in `review/<job>.md`.
- `block` and `exit: { kind: unsafe }` only in safety checks and inspection calls.
- Any exit (unsafe, not_covered, not_needed, shop_only) reached with something apart, or with the bike not ready to ride, names what to put back and has `show_how_from`.

## Structure

- Diagnoses and the routine check: `hands_off` inspections only, cheapest and most likely first. Hands-off means nothing is taken apart and no setting is changed; riding and shifting count as hands-off.
- **Where a finding leads is the flow's, not the check's** (example `diagnoses/gears-shift-badly.yaml`): each item lists `leads_to: { <state>: { job, urgency } }` for the states that are a finding; the good state has none. A diagnosis leads only to jobs and ends with `all_fine` (text and a job lead). The routine check may lead to `{ diagnosis, urgency }` instead, when the cause still has to be found. Unrideable is `urgency: do_not_ride`.
- **One file per job:** `jobs/<job id>.yaml`, read top to bottom. `job`: the header (covers, service, shop; with a tutorial also difficulty and choices). `flow`: the tutorial as a short outline. `cards`: the job's own cards, each once, in the order the flow first uses them (the check warns otherwise). A job without a tutorial has only `job`. Jobs are split by mechanism, so a file stays a few hundred lines.
- **The flow:** `work` ending with the safety checks (always, after work on brakes, wheels or anything load-bearing), then `finish`. An item is a card id, `{ procedure: id }` (a shared sequence) or `{ inspect: id, outcomes }` (a shared check). Where the order of work differs (by mechanism or how the bike is held), `ways` names each way with its `when` (first match wins), and a `branch` at each point where they differ lists every way's items (`[]` for none). No branch inside a branch.
- **Holding options per job** (owner, R-08 accepted 2026-11-27): a job offers only the ways of holding the bike that suit it, listed in its header, `choices: [{ hold_bike: [stand, hang, upside_down] }]` (a wheel-out job leaves out `ground`). The check walks only the offered options, so no way and no `not_covered` is needed for the others; a test bike may pick only an offered one. A plain `choices: [hold_bike]` offers every option; write the list anyway, so the choice is visible.
- Anything not covered ends in `not_covered` with a clear message. Which bikes a job covers is written once, in the job file's `covers`. Its tutorial reads it before any way; a diagnosis reads it with `covers_like: <job>`. A fact only the tutorial's cards need is read by those cards (`when` with `if_unknown: ask`; example `drive.barrel_adjuster` on `check-cable-tension`), so the tutorial asks it in its facts phase and the diagnosis never does. The ways then only split the covered bikes. The not-covered screen offers a shop and the assistant itself, so the texts say only why.
- Write each thing once. A card two jobs use, or a procedure uses, goes in `steps/` (the check rejects a job's own card anywhere else); a run used by more than one job is a procedure. Card ids differ from every inspection and procedure id. Never copy a text or a condition into a second file.
