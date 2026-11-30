# Bike care app

A phone app that helps a beginner find out what is wrong with their bike and fix it, step by step, with a 3D view of the part. Test build: https://bike-care-app.netlify.app/

The rule behind it: **all repair knowledge lives in `content/`; the player has none.** The build tool checks the content and writes the bundle the player reads.

## The map

**[`docs/architecture/overview.md`](docs/architecture/overview.md)** shows the whole structure on one page: the areas and their folders, how data flows from content and 3D models to the app, which guide and which skill an agent uses for which task, the commands, and the tools that already exist.

## How work is done

There are no session prompt files. You describe a task in chat; for a big one the agent proposes a plan and a split into parts and waits for your okay. All state is in:

- **`git log`**: what was done.
- **the pull request**: a task of more than one commit is done on a branch; its pull request says what the work was for, whether it worked, the choices the agent made without you, and its questions. You merge it ("Rebase and merge"). A one-commit task goes straight to `main` and the agent's final message says the same. Nothing is kept in a file of choices or decisions; an answer that matters later becomes a rule where it applies (a guide, a job file, `docs/architecture/content-model.md`).
- **the `CLAUDE.md` guides**: how each area works, kept short and next to its code, so an agent loads only the area it works in. The root `CLAUDE.md` has only the rules for every agent.
- **the skills** in `.claude/skills/`: step-by-step recipes (change content, check the 3D view, deploy the test build, verify, add a 3D part).
- **`docs/requests.md`**: what the schema cannot express yet, and what slows agents down. Agents do cheap, revertible fixes at once and ask you about them afterwards; schema changes wait for you.

Before a pull request or a push to `main` the `verify` skill runs the checks (`npm run check`, `npm test`, and for player changes the e2e journeys plus a few screenshots).

## Pictures

No picture is committed except the model textures in `assets-src/`. Screenshots and probe images are written to `scratch/` by the agent that asks for them, are read only by that agent, and are regenerated on demand.
