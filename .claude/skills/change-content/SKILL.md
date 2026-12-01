---
name: change-content
description: Write or change repair content in this repo (tutorials, diagnoses, the routine check, facts, cards, checks, tools) or a test bike in profiles/, then check it and read it as the user sees it. Use for any edit under content/ or profiles/.
---

# Change content

The rules for what you write, and the golden example to copy, are in `content/CLAUDE.md`; every field is in `schema/`.

1. **Find where it goes:** the "Where" column in `docs/architecture/content-model.md`.
2. **`npm run check`** after every edit. Fix every error from its message; you should not need to read the build tool.
3. **Test bikes.** When a journey changes, update its profile in `profiles/` (answers, `tutorial_sees`, choices) until the check passes (it walks each journey with the app's own logic, `core/walk.ts`, and names the profile line that lacks an answer), and say in your final message which journeys now end differently.
4. **Read what the user sees**, not the YAML: `reviews/flows/<flow>.md` (the whole flow, each card in full with a link that opens it in `npm run dev`), `reviews/journeys/`, `reviews/sheet.md` (bike sheet, job texts, state labels, tools). `npm run walk -- --list` lists the paths; `npm run walk -- <path-id>` prints one.
5. **Review units.** Each flow file, each profile journey and each sheet entry has a hash (`flow:`, `journey:`, `sheet:`); a sign-off in `reviews/ledger.yaml` (created by the first sign) holds while the hash is unchanged. `npm run review -- status` lists them. You sign only as agent: `npm run review -- sign <unit> --role agent --by <run id>` (verdict `read`, or `--verdict changes_requested --note "..."`), after reading the unit as a beginner would. An agent's read never counts as approval; only a mechanic (a person) approves, and the tool refuses `--role mechanic` inside Claude Code. Never edit the ledger by hand except to append; never sign a unit you did not read. Findings name the unit id, and the path id when they came from a single path.
6. **3D fields** (`focus`, `show`, `view`, `animation`) changed: look at the result with the `check-3d` skill.
