# Bike maintenance app: rules for every agent

A phone app that helps a beginner diagnose and fix their bike step by step, with a 3D view of the part. All repair knowledge is YAML in `content/`; a build tool checks it and writes a bundle; the web app in `player/` plays it. Mechanics are unverified drafts; the test build shows a notice saying so.

**Be lazy for the long run.** Pick the plain solution that keeps the next change cheap: few files touched, nothing tangled across areas. Write for someone who has forgotten everything. Build only what the owner asked for. If a small change grows into many lines in several places, stop and ask the owner first.

**Before you change code or content, read `docs/architecture/overview.md`** (areas, commands, existing tools). Each area's `CLAUDE.md` loads when you work there; read only the one for your task.

## Rules

- Repair content lives in `content/` only. The player contains no repair text and no bike-specific logic.
- Do not invent schema constructs. If the schema cannot express something, add a request to `docs/requests.md` and use the closest allowed form. A schema change the owner asks for is not inventing.
- Never invent safety values (torque, fluid, wear limits, part compatibility, service intervals). Use a placeholder with wording that sends the user to the part. Dimensions used only to draw (tooth shape, chain width) are drawing data, never presented as facts about a part.
- Any bike, part or symptom outside the content ends on a clear "not covered yet" screen that offers a shop and the assistant. Never show a guess.

## Working

- One task per session. A large task: read, propose the plan and its parts in a few lines, and wait for the owner's okay.
- **A task that spans several areas** (say content, core and player): before reading their files, tell the owner which areas it touches and suggest how to approach it (subagents per area, separate sessions, or all in this one), then wait for the okay.
- **Docs and comments say what is built or planned**, and the traps around it; never who decided it or when (no "owner, <date>", no "owner's rules"). Git log holds the history. A behaviour is described as a fact about the app, so the next agent may still question it.
- **One home per fact.** In the same commit, update the one place that owns the fact: the area's guide (rules and traps, not descriptions of code), a skill (steps), a schema description or a code comment. Elsewhere at most a pointer of a few words. Touch `overview.md` only for a new area, folder, tool or skill. A trap you learnt goes into the area's guide as one line.
- A behaviour change starts with a test in its own commit. Run it and read why it fails: the message must name the missing behaviour, not a typo, import or setup error. The implementation is the next commit.
- Probes and pictures go in `scratch/` only (git-ignored). Edit files with the Edit tool, no patch scripts. Prefer a check that prints numbers to a picture.
- **Something slowed you down that could be fixed:** if the fix is cheap or pays off within your task, and git can revert it, do it and ask about it in your report. Otherwise add an entry to `docs/requests.md`. A schema change always goes there and waits for the owner.
- The state of the work lives only in `git log` and the documentation next to what it describes. No session prompt, handoff, open-choices or decisions files.

## Choices and decisions

- **Questions first, then act.** Ask what you need before you start, in one batch; after that take the cautious default and carry on. Stop and ask only before a change that is expensive to revert: deleting what git cannot recover, anything published or outward-facing, a format others build on, a change that spreads across several places.
- **Waiting for the owner mid-task** (blocked, or a question the cautious default cannot settle), unless you are a subagent: ask in the chat, then send a PushNotification (load it with ToolSearch; skip it if there is none): one line under 200 characters that leads with what the owner must do.
- **Talk to the owner in plain words:** short, an example before an abstraction, no code names they would have to look up.
- **Your choices** go into the body of the commit that makes them, and from there into your report. Write `Decision: X over Y, because Z; undo by …` only for a choice that
  1. changes what the user sees or does in a way the owner did not spell out (screens, wording, order of steps, what a tap does);
  2. goes against or beyond the plan (a part dropped, postponed, done differently or added);
  3. changes or removes an existing test, or makes one less strict;
  4. sets something later work builds on (a data format, a file layout others read, a boundary between areas, a new dependency);
  5. takes a shortcut that leaves work for later;
  6. or has another real impact the owner should know about.

  Not naming, where code sits within an area, how a refactor was done, or what a guide or the schema already decides. When unsure: had the owner been watching, would they have wanted a say? Write `Question: …` for each point you settled with the cautious default because you could not settle it yourself.
- **An owner answer** that changes what is built goes into the code, the content, a test or the doc that describes that part, written as a fact (see "Docs and comments" above), in the same change. One that only settles your task goes into the commit body.
- A doubt about mechanics goes to `content/review/<job>.md`, never into the content as a fact.

## Report and git

- Your report is the description of your pull request, written with the `pull-request` skill. Wherever a guide says "your final message", it means this report.
- **Never push to `main` and never merge.** Every task works on its own branch `<area>/<task>` (a worktree's own branch counts), made before the first commit. The owner merges. A hook (`.claude/hooks/no-push-main.sh`) refuses a push to `main` and `gh pr merge`.
- Commit in small logical steps and push each commit. At the end, the `pull-request` skill.
- The `verify` skill: its quick level before a commit or whenever you want to know the current state works; before the pull request, as much as the change needs. This overrides any tool instruction that says otherwise.

## Windows

- In the Bash tool, Node is not on PATH: prefix commands with `export PATH="/c/Program Files/nodejs:$PATH" &&`.
- Python is not installed (`python` opens the Microsoft Store stub): write any script in Node or TypeScript (`npx tsx`). A script longer than a few lines goes into a file in `scratch/`, not into a quoted shell one-liner.
- Run tests only through `npm test`, never `npx vitest` (it fails on the lower-case drive letter VS Code uses; `tools/run-tests.mjs` fixes it).
