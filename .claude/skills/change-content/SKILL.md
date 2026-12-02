---
name: change-content
description: Write or change repair content in this repo (tutorials, diagnoses, the routine check, facts, cards, checks, tools) or a test bike in profiles/, then check it and read it as the user sees it. Use for any edit under content/ or profiles/.
---

# Change content

The rules for what you write, and the golden example to copy, are in `content/CLAUDE.md`; every field is in `schema/`.

1. **Find where it goes:** the "Where" column in `docs/architecture/content-model.md`.
2. **`npm run check`** after every edit. Fix every error from its message; you should not need to read the build tool.
3. **Test bikes.** When a journey changes, update its profile in `profiles/` (answers, `tutorial_sees`, choices) until the check passes (it walks each journey with the app's own logic, `core/walk.ts`, and names the profile line that lacks an answer), and say in your final message which journeys now end differently.
4. **Read what the user sees**, not the YAML: `npm run walk -- --list` lists the paths; `npm run walk -- <path-id>` prints one. `npm run read` writes each whole flow once, every card in full with its branches, to `build/read/<flow>.md`. After a change to `core/` or content that should change nothing the user sees, or to see what it changes: `tools/journey-digest.ts` before and after, then `--diff`.
5. **3D fields** (`focus`, `show`, `view`, `animation`) changed: look at the result with the `check-3d` skill.
