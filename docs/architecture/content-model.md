# The content model

The words content, the build tool and the app share, and how a flow runs. Every field is in `schema/`; the rules for writing are in `content/CLAUDE.md`.

| Word | What it is | Where |
| --- | --- | --- |
| fact | a lasting property of the bike (`drive.gear_type`), asked in the facts phase, kept on the bike when the user saves it | `content/facts.yaml` |
| check | a shared look, listen or feel with two or three named states (an inspection in the files); not the routine check, not `npm run check` | `content/inspections.yaml` |
| card | one screen of a flow: an action, a check or a safety check (a step in the files) | the job file; `content/steps/` when shared |
| procedure | a shared run of cards, one implementation per fact or tool | `content/procedures.yaml` |
| run choice | asked fresh in every run, never stored (`choice.hold_bike`) | `content/choices.yaml` |
| tool, tool set, part | what the user needs; tools are owned, parts are bought | `content/tools.yaml` |
| system | a section of the bike (Frame, Gears, Brakes, ...) with its values and its slots | `content/facts.yaml` (`systems`) |
| slot | a place on the bike that holds a component: a text fact in a system's parts (`drive.rear_derailleur_model`); screens may call it a part | `content/facts.yaml` |
| component | what sits in a slot, with the facts it implies (categories and counts only); fictional sample data | `content/components.yaml` |
| bike model | a bike a user can add by name (brand, model, version, year), with its facts and components; fictional sample data | `content/models.yaml` |
| state label | anything to undo before riding: what is apart, or a bike in a stand, hung or upside down (`sets`, `clears`, `forbidden_while`); its optional `scene` is its 3D look | `content/states.yaml` |
| job | one fix: covers, shop route, service, and maybe a tutorial | `content/jobs/<job>.yaml` |
| flow | a diagnosis, the routine check, or a tutorial (a job's `flow`) | `content/diagnoses/`, `content/checks/`, `content/jobs/` |
| test bike | a profile: a bike, its journeys and the answers its owner gives | `profiles/` |
| finding | the dated state a check reported on a bike | the garage |
| the garage | the user's saved bikes (facts, findings, finished jobs) and owned tools | `player/src/engine/store.ts` |

- A check carries the knowledge: what to look at, its states with neutral meanings, its help texts and whether it needs riding (`ride`). The flow that runs it says where each finding leads (`leads_to` per state, with an urgency; unrideable is `do_not_ride`): a diagnosis only to jobs, the routine check to a job or a diagnosis; a tutorial maps states to outcomes. So no flow can lead back into itself, and no decision trees are written. A finding with a lead becomes a to-do on the bike; one that leads to a diagnosis is a to-do that opens that diagnosis.
- A diagnosis ends with `all_fine` when no check found anything: a text on what it could still be and a lead (a job, with its urgency), so there is always a to-do.
- A tap inside a card is not stored. Only facts, findings and finished jobs reach the garage.
- Branches exist only in the file: the app picks the way from facts and run choices, so the user sees one straight list. An exit reached with something apart names what to put back and jumps ahead to the cards that show how (`show_how_from`).

## How a flow runs

How each kind of flow works, built or planned. Not built yet: the routine check's overview, a tools phase outside tutorials (R-11).

- **Three kinds, kept apart.** Diagnosis, routine check and tutorial stay separate kinds in content and in the app (never one list), each with its own look and a clear hand-over screen between phases. A routine check may lead to a diagnosis or a tutorial, a diagnosis to a tutorial; nothing else. Checks are shared by all three.
- **Never the same check twice in a session.** A check the user already answered is not shown again before the work starts; after the work, a check is a re-check and is shown.
- **Intro.** Every flow opens with a short intro: its kind, its title, what it takes (rough time, number of checks or steps, test rides, a tutorial's difficulty) and a Start button. It comes right after the bike is chosen, and again when one flow hands over to the next (a tutorial from a diagnosis says where it came from). A flow that cannot run for this bike (not covered, wrong bike) skips it. Times are rough: never under 5 minutes, in steps of 5, a range like "20–30 min", never "at most".
- **Phases.** Every flow runs, in this order: intro, position (front or rear, when the flow has one), facts (no 3D, except questions with 3D fields, which come last; a fact is asked only while a path still ahead reads it), the offer to save them, in a tutorial "Made for your bike", tools and parts (one screen), how to hold the bike, then the main phase. A tutorial reached from a diagnosis skips the facts already known but shows its own tools and parts and asks its own facts.
- **Known values.** A value known from any source (an earlier answer, the bike's catalog model, a component in a slot) is never asked. "Made for your bike" lists the values the tutorial uses on this bike (its way, its tools, its cards' texts), each with where it came from; it shows only when at least one of them was not answered in this run, and "Not right?" asks a value again. Sources that disagree stay silent until a flow reads the value; then its question says what each says, and after the answer the app offers to mark the parts that lost as not sure (saved like an answer; "Leave it" changes nothing).
- **Holding the bike.** The work stand is an optional tool; ticked, the holding question is skipped (its heavy-bike warning shows under it on the tools screen); without it the user picks among the job's other options. No hook in the tool list. The question comes only when the flow branches on it for this bike and more than one option is left (a single one is taken without asking); a job offers only the options that suit it (`content/CLAUDE.md`). The app recommends and warns (every option and step that lifts, hangs or turns the bike warns about heavy bikes) but never decides, and never judges by bike type. Without a way to lift the bike, the user adjusts while it stands and tests by riding, changing settings only when stopped.
- **Tools list before holding:** it lists the tools every offered way of holding the bike uses; an aid of one way only (the mat for upside down) shows only on that way's card. The tools a run choice's `recommended` option requires are listed as helpful; ticked, that option is taken without asking (the first such option wins). The tools the other options require are never listed.
- **Diagnosis.** Every check must be answered and has a help icon (why, how, ask the assistant). Fine: shown as good, then on by itself. The first answer that points to a cause ends it at once, on "most likely cause": what the answer means, what the user saw, a to-do, maybe unrideable, then do it myself, shop or later. All fine: text on what it could still be, maybe unrideable, always a to-do. After a tutorial started from a diagnosis, "Is the problem gone?" is asked.
- **Routine check.** Same look as a diagnosis, but a finding does not end it: explained, to-do (maybe unrideable), then on (recommended) or, if the user wants, what was found so far; that early result lists the checks not looked at yet and can still finish the check. A check that needs riding after an unrideable finding is skipped with a warning. At the end an overview of all to-dos with shop price, tutorial time and parts; "no estimate yet" while prices are placeholders.
- **Tutorial.** It can be swiped from start to end; only a tap on a problem can lead to an exit. No loops: the user taps a different answer once it is fixed. It runs no checks before the work and learns no facts about the bike, only its current state (to-dos, do not ride). At the end the app asks whether the job is done; only a yes marks the matching to-do done. After a tutorial started from a diagnosis, its question "Did it fix it?" is that ask.
- **Niche variants.** Rare variants a beginner cannot recognise are never asked about; when the bike's data reveals one, the user sees "not supported yet" with a shop and the assistant. Rare variants the user can see are found before any work starts and end the same way.
