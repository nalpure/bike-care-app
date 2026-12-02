# The content model

The words content, the build tool and the app share, and how a flow runs. Every field is in `schema/`; the rules for writing are in `content/CLAUDE.md`.

| Word | What it is | Where |
| --- | --- | --- |
| fact | a lasting property of the bike (`drive.gear_type`), asked in the facts phase, kept on the bike when the user saves it | `content/facts.yaml` |
| check | a shared look, listen or feel with two or three named states (called an inspection in the files); not the routine check, not `npm run check` | `content/inspections.yaml` |
| card | one screen of a flow: an action, a check or a safety check (called a step in the files) | the job file; `content/steps/` when shared |
| procedure | a shared run of cards, one implementation per fact or tool | `content/procedures.yaml` |
| run choice | asked fresh in every run, never stored (`choice.hold_bike`, whose values are the holding options) | `content/choices.yaml` |
| tool, tool set, part | what the user needs; tools are owned, parts are bought | `content/tools.yaml` |
| state label | anything to undo before riding: what is apart, or a bike in a stand, hung or upside down (`sets`, `clears`, `forbidden_while`); its optional `scene` says how the 3D view holds the bike and which parts it leaves off | `content/states.yaml` |
| job | one fix: covers, shop route (what to tell, price), service, and maybe a tutorial | `content/jobs/<job>.yaml` |
| flow | a diagnosis, the routine check, or a tutorial (a job's `flow`) | `content/diagnoses/`, `content/checks/`, `content/jobs/` |
| 3D to-do | a planned 3D name (`PLANNED` in `catalog/3d.ts`: content may use it, the 3D view has not built it) that a flow can show; listed per flow in `build/report.md`, and the 3D view shows "3D view not ready" on that card | `catalog/3d.ts` |
| test bike | a profile: a bike, its journeys and the answers its owner gives | `profiles/` |
| finding | the dated state a check reported on a bike | the garage |
| the garage | the user's saved bikes (facts, findings, finished jobs) and owned tools | `player/src/engine/store.ts` |

- A check carries the knowledge: what to look at, its states with neutral meanings, its help texts (`why`, `how`) and whether it needs riding (`ride`). The flow that runs it says where each finding leads (`leads_to` per state on its item, with an urgency; unrideable is `do_not_ride`): a diagnosis only to jobs, the routine check to a job or a diagnosis; a tutorial maps states to outcomes. So no flow can lead back into itself. No decision trees are written. A finding with a lead becomes a to-do on the bike; one that leads to a diagnosis is a to-do that opens that diagnosis (owner, 2026-11-30).
- A diagnosis ends with `all_fine` when no check found anything: a text on what it could still be and a lead (a job, with its urgency), so there is always a to-do.
- A tap inside a card is not stored. Only facts, findings and finished jobs reach the garage.
- Branches exist only in the file: the app picks the way from facts and run choices, so the user sees one straight list. An exit reached with something apart names what to put back and jumps ahead to the cards that show how (`show_how_from`).
- Every card has `minutes`; the app and the report sum them along a path.

## How a flow runs

The owner's rules for every flow. Where the app does not do this yet (the routine check's overview, a tools phase outside tutorials: R-11), it is not built yet.

- **Three kinds, kept apart.** Diagnosis, routine check and tutorial stay separate kinds in content and in the app (never one list), each with its own look and a clear hand-over screen between phases. A routine check may lead to a diagnosis or a tutorial, a diagnosis to a tutorial; nothing else. Checks are shared by all three.
- **Never the same check twice in a session.** A check the user already answered is not shown again before the work starts; after the work, a check is a re-check and is shown.
- **Phases.** Every flow runs, in this order: position (front or rear, when the flow has one), facts (no 3D, except questions with 3D fields, which come last; a fact is asked only while a path still ahead reads it), the offer to save them, tools and parts (one screen), how to hold the bike, then the main phase. A tutorial reached from a diagnosis skips the facts already known but shows its own tools and parts and asks its own facts. The work stand is an optional tool; ticked, the holding question is skipped (the stand option's heavy-bike warning shows under it on the tools screen); without it the user picks among the job's other options. No hook in the tool list. The holding question comes only when the flow branches on it for this bike and more than one option is left (owner, 2026-11-30: a single one is taken without asking), and a job offers only the holding options that suit it (`choices: [{ hold_bike: [...] }]` in its header).
- **Tools list before holding** (owner, 2026-11-30): it lists the tools every offered way of holding the bike uses; an aid of one way only (the mat for upside down) shows only on that way's card. In general, the tools a run choice's `recommended` option requires are listed as helpful; ticked, that option is taken without asking (the first such option wins). The tools the other options require are never listed.
- **No phase intros** (owner, 2026-11-30): a screen that only announces a phase costs a tap. The screens between phases (the save offer, tools and parts, holding) stay, and each screen carries its phase title ("About your bike" on a question, "Tools and parts"). No numbering, no progress strip on them.
- **Holding the bike.** The app recommends and warns (every option and step that lifts, hangs or turns the bike warns about heavy bikes) but never decides, and never judges by bike type. Without a way to lift the bike, the user adjusts while it stands and tests by riding, changing settings only when stopped.
- **Diagnosis.** Every check must be answered and has a help icon (why, how, ask the assistant). Fine: shown as good, then on by itself. A finding ends it: what is wrong, a to-do, maybe unrideable, then shop, tutorial or later. All fine: text on what it could still be, maybe unrideable, always a to-do. After a tutorial started from a diagnosis, "Is the problem gone?" is asked.
- **Routine check.** Same look as a diagnosis, but a finding does not end it: explained, to-do (maybe unrideable), then on. A check that needs riding after an unrideable finding is skipped with a warning. At the end an overview of all to-dos with shop price, tutorial time and parts; "no estimate yet" while prices are placeholders.
- **Tutorial.** It can be swiped from start to end; only a tap on a problem can lead to an exit. No loops: the user taps a different answer once it is fixed. It runs no checks before the work and learns no facts about the bike, only its current state (to-dos, do not ride). At the end the app asks whether the job is done; only a yes marks the matching to-do done (owner, 2026-11-29). After a tutorial started from a diagnosis, its question "Did it fix it?" is that ask.
- **Niche variants.** Rare variants a beginner cannot recognise are never asked about; when the bike's data reveals one, the user sees "not supported yet" with a shop and the assistant. Rare variants the user can see are found before any work starts and end the same way.

## Review

The owner's rules for reviewing content (2026-11-30). Review happens in files first (`reviews/`, written by `npm run check`), in the app later. One file per flow (`reviews/flows/<id>.md`: everything read in it, in its order, each card in full with who reaches it and a link that opens it in the dev app), one per test bike's journeys (`reviews/journeys/`), and `reviews/sheet.md` for what no flow shows. A mechanic approves each file's unit; an agent's read never counts. Sign-offs stay in `reviews/ledger.yaml` (`npm run review`) and hold while the unit's hash is unchanged.
