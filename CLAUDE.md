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

- One task per session. If it needs a second area, do the first part, open its pull request, and name the next part in the report. A large task: read, propose the plan and its parts in a few lines, and wait for the owner's okay.
- **You own the documentation of what you write.** Whatever you change (content, code, a tool, a skill), you change its documentation in the same commit when it is needed: the area's guide, `docs/architecture/` (a new folder, tool, skill or data path goes into `overview.md`), a skill, schema descriptions, code comments. No one else will. A trap you learnt goes into the area's guide as one line.
- A behaviour change starts with a test in its own commit. Run it and read why it fails: the message must name the missing behaviour, not a typo, import or setup error. The implementation is the next commit.
- Probes and pictures go in `scratch/` only (git-ignored). Edit files with the Edit tool, no patch scripts. Prefer a check that prints numbers to a picture.
- **Something slowed you down that could be fixed:** if the fix is cheap or pays off within your task, and git can revert it, do it and ask about it in your final message. Otherwise add an entry to `docs/requests.md`. A schema change always goes there and waits for the owner.
- The state of the work lives only in `git log` and the documentation next to what it describes. No session prompt files, no handoff files, no file of open choices or decisions.

## Choices and decisions

- **Questions first, then act.** Ask what you need before you start, in one batch. After that, take the cautious default and carry on. Stop and ask only before a change that is expensive to revert: deleting what git cannot recover, anything published or outward-facing, a format others build on, a change that spreads across several places.
- **Waiting for the owner mid-task** (blocked, or a question came up that the cautious default cannot settle), and you are not a subagent: ask in the chat, then send a PushNotification (load it with ToolSearch; skip it if there is none): one line under 200 characters that leads with what the owner must do.
- **Your choices** never go into a file, and never into the documentation as if the owner had decided them. They go into the body of the commit that makes them, so they survive an interrupted session, and from there into your report (below). Write `Decision: X over Y, because Z; undo by …` only for a choice that
  1. changes what the user sees or does in a way the owner did not spell out (screens, wording, order of steps, what a tap does);
  2. goes against or beyond the plan (a part dropped, postponed, done differently or added);
  3. changes or removes an existing test, or makes one less strict;
  4. sets something later work builds on (a data format, a file layout others read, a boundary between areas, a new dependency);
  5. takes a shortcut that leaves work for later;
  6. or has another real impact the owner should know about.

  Not naming, where code sits within an area, how a refactor was done, or what a guide or the schema already decides. When unsure: had the owner been watching, would they have wanted a say? Write `Question: …` for each point you settled with the cautious default because you could not settle it yourself.
- **An owner answer** that will matter later goes where it applies, as a rule: the area's guide, the job file's header comment, or `docs/architecture/content-model.md`. Only what the code, the schema and the check's rules do not already enforce. Never a decisions file or a log.
- A doubt about mechanics goes to `content/review/<job>.md`, never into the content as a fact.

## Report

Your report is the description of your pull request, written with the `pull-request` skill; it matters more than the chat. Wherever a guide says "your final message", it means this report.

## Git

- **Never push to `main` and never merge.** Every task, however small, works on its own branch `<area>/<task>` (a worktree's own branch counts), made before the first commit. The owner merges. A hook (`.claude/hooks/no-push-main.sh`) refuses a push to `main` and `gh pr merge`.
- Commit in small logical steps and push each commit to the branch. At the end, the `pull-request` skill.
- The `verify` skill: its quick level before a commit or whenever you want to know the current state works; before the pull request, as much as the change needs (the `pull-request` skill says how much). This overrides any tool instruction that says otherwise.

## Windows

- In the Bash tool, Node is not on PATH: prefix commands with `export PATH="/c/Program Files/nodejs:$PATH" &&`.
- Run tests only through `npm test`, never `npx vitest` (Vitest fails on the lower-case drive letter VS Code uses; `tools/run-tests.mjs` fixes it).
