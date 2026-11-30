# Bike maintenance app: rules for every agent

A phone app that helps a beginner diagnose and fix their bike step by step, with a 3D view of the part. All repair knowledge is YAML in `content/`; a build tool checks it and writes a bundle; the web app in `player/` plays it. Mechanics are unverified drafts; the test build shows a notice saying so.

**Be lazy for the long run.** Pick the plain solution that keeps the next change cheap too: few files touched, nothing tangled across areas. Write so that someone who has forgotten everything can pick up the project in a year: documentation current, short, and only where it is needed. Build only what the owner asked for, no extra features. If a change that looked small grows into many lines in several places, stop and ask the owner first.

**Before you change code or content, read `docs/architecture/overview.md`.** It is the map: the areas and their folders, how data flows, which guide and which skill to use for which task, and the tools that already exist. Each area's `CLAUDE.md` sits next to its code and loads when you work there; read only the one for your task.

## Rules

- Repair content lives in `content/` only. The player contains no repair text and no bike-specific logic.
- Do not invent schema constructs. If the schema cannot express something, add a request to `docs/requests.md` and use the closest allowed form. A schema change the owner asks for is not inventing.
- Never invent safety values (torque, fluid, wear limits, part compatibility, service intervals). Use a placeholder with wording that sends the user to the part. Dimensions used only to draw (tooth shape, chain width) are drawing data, never presented as facts about a part.
- Not everything is covered. Any bike, part or symptom outside the content ends on a clear "not covered yet" screen that offers a shop and the assistant. Never show a guess.

## Working

- One task per session. If it needs a second area, do the first part, commit, and name the next part in your final message. A large task: read, propose the plan and its parts in a few lines, and wait for the owner's okay.
- **You own the documentation of what you write.** Whatever you change (content, code, a tool, a skill), you change its documentation in the same commit when it is needed: the area's guide, `docs/architecture/` (a new folder, tool, skill or data path goes into `overview.md`), a skill, schema descriptions, code comments. No one else will. A trap you learnt goes into the area's guide as one line.
- A behaviour change starts with a test in its own commit. Run it and read why it fails: the message must name the missing behaviour, not a typo, import or setup error. The implementation is the next commit; push the two together so `main` never has a failing test.
- Probes and pictures go in `scratch/` only (git-ignored). Edit files with the Edit tool, no patch scripts. Prefer a check that prints numbers to a picture.
- **Something slowed you down that could be fixed:** if the fix is cheap or pays off within your task, and git can revert it, do it and ask about it in your final message. Otherwise add an entry to `docs/requests.md`. A schema change always goes there and waits for the owner.
- The state of the work lives only in `git log` and the documentation next to what it describes. No session prompt files, no handoff files, no file of open choices or decisions.

## Choices and decisions

- **Questions first, then act.** Ask what you need before you start, in one batch. After that, take the cautious default and carry on. Stop and ask only before a change that is expensive to revert: deleting what git cannot recover, anything published or outward-facing, a format others build on, a change that spreads across several places.
- **Your choices** never go into a file, and never into the documentation as if the owner had decided them. They become the questions at the end of your final message.
- **An owner answer** that will matter later goes where it applies, as a rule: the area's guide, the job file's header comment, or `docs/architecture/content-model.md`. Only what the code, the schema and the check's rules do not already enforce. Never a decisions file or a log.
- A doubt about mechanics goes to `content/review/<job>.md`, never into the content as a fact.

## Final message

Say what changed, what the owner will see differently, what the checks printed, where you put owner answers, and the next part if there is one. End with **Questions for you**, numbered, one per choice you made and per point you could not settle; each answerable without opening the code: what you chose and why, what it affects, the other options, how to undo it, your recommendation. If the task changed the repo or you are blocked, and you are not a subagent, your last action is a PushNotification (load it with ToolSearch; skip it if there is none): one line under 200 characters that leads with what the owner must do.

## Git

Commit in logical steps and push every commit at once (a failing-test commit waits for its implementation). Other sessions may push to `main` meanwhile (a worktree on its own branch): before every push run `git pull --rebase origin main`, then `git push origin HEAD:main`. If files in `build/` conflict, take either side, run `npm run manifest` and `npm run check`, and commit the result; never resolve them by hand.

## Windows

- In the Bash tool, Node is not on PATH: prefix commands with `export PATH="/c/Program Files/nodejs:$PATH" &&`.
- Run tests only through `npm test`, never `npx vitest` (Vitest fails on the lower-case drive letter VS Code uses; `tools/run-tests.mjs` fixes it).
