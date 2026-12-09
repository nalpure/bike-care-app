# Engine: guide for agents

`player/src/engine/` is what the app keeps and knows about bikes, with no DOM; keep it that way. The flow logic is in `core/` (`core/CLAUDE.md`); the UI calls the journey's actions through `app.act()` and renders again. Read first: `docs/architecture/content-model.md`, "How a flow runs".

- **Storage:** `store.ts`, key `bike-app/v2`, wrapped so the app works without localStorage. No bike is "in use": every flow starts on `ui/pick.ts`. A first start and a reset fill the garage from the bundle's `demo_bikes`. Version 1 data is dropped, not migrated. The `Bike` and `Finding` types are in `core/garage.ts`, not here.
- **No flow logic here:** the engine imports only types from `core/` (`import type`; `tools/test/imports.test.ts`). What needs core (`todos`, describing a journey) the screens call and hand over as plain data.
- **Notes:** a note keeps `text`, `bike`, the screen (`unit`, `title`), `content_hash`, the app's `version` (`src/version.ts`), and in a flow the `link` of that screen (every tester, no `?dev`) and its `lines`, written when it is saved (`describeJourney`); the export prints them as saved and never replays the link. The Screen line is said once per note, as the group header in the Notes tab already has it: a note there shows its date and, when a group mixes bikes, its bike. Export text: `docs/sharing.md`.
