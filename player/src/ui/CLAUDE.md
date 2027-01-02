# UI: guide for agents

`player/src/ui/` renders one screen at a time with `h()` from `player/src/dom.ts`. Read first: `docs/architecture/content-model.md`, "How a flow runs". What a screen looks like is in the code, the e2e tests and the design canvas; this guide holds what is easy to get wrong.

## Screens

- A new decision about what a tap, swipe or key does (where it leads, when the flow moves on) goes in `core/` or `src/engine/`, where a unit test reaches it; the screen code calls it and draws. The unit tests do not load `src/ui/`, so only the slow browser tests cover code here. Existing logic moves only when a task changes it anyway.
- The bike page shows the verdict on the bike (`knownBike`, `core/known.ts`), never `bike.facts` alone: a catalog bike's values are not in its facts. A value set there goes through `Store.setFact`, which dates it.
- `#root[data-view]` names the screen (`journey:card:<id>`); the e2e tests and `window.__app` (the App) rely on it.
- The done screen: only "Yes" calls `markDone`.
- Adding a bike by name (`addbike.ts`, garage and pick) filters its options in place while typing: a redraw per key would drop the input's focus and close the phone's keyboard.
- The finder (`part.ts`) also answers in place while typing. What is typed and not sent yet lives in `draft` there, so a sheet or a turned phone does not lose it. It contains no text about a particular part: that comes from the bundle (`part_texts`). Its screens have the assistant in the top bar (`bar`), as the floating button would lie on the picture. Which words lead to which question changes with the parts in the content: the browser test shows one question by itself by replacing `journey.partAnswer`.
- A tutorial card is never locked and never waits for a tap (the check's rule `tutorial-swipe`): going on after a problem answer means "fixed now"; an answer that exits still exits. Two answers wait for a tap: an open turn helper (`turn.ts`) and a small question. The turn helper's amount, direction and big button have to fit 320 x 568 without scrolling (`extras/turn-helper`). A card of a diagnosis or the routine check waiting for its answer stays locked.
- Tapping a question's answer does not first mark it in 3D.
- The flow is named "Routine check"; its entry behind the Care door reads "Quick check". Both are meant.
- Care's door rows open their own list (`View` `door`, no tab bar); Back on "Which bike is it?" returns to that list. Symptoms and tutorials are grouped by `area` (`Content.byArea`).
- Every Next in a flow is `.btn.next`. A choice that leads to another flow wears that flow's colour and chip (`.card.handover` with `data-kind`); a flow's end echoes its intro (`echoIntro`).
- A question whose screen has `stage` hosts the 3D view like the exit screen (`main.app.exitapp.qapp`, `data-test="question-3d"`); in text-only mode it is a plain question.

## Bike page

- `bike.ts` is the frame, each `bike-*.ts` one screen under the picture, `bike-sheet.ts` the sheet that asks for one fact, `bike-add.ts` the sheet of the Add ring and the button that takes such a system away again (both for the systems with `add` in `content/facts.yaml`). What is open (`BikeState`) lives in the app's view, so a guide started here comes back to the same place; `#root[data-view]` is `bike:<id>` for the main screen, else `bike:<id>:<screen or system>`. What a line says, which rows and questions Service has and where a job leads: `src/engine/service-page.ts`, `systems.ts`, `months.ts`.
- `App.render` updates the open page in place (`patchBike`). Never replace the frame's elements or a field in use: the flight, the scroll position, a half-typed number and an open date picker would be lost. Put rebuilt elements in with `swap`.
- A redraw after a field's `change` or `blur` goes through `later`: that event comes in the middle of the next tap, and a redraw at once replaces the button before its click.
- A key press that closes a field or the sheet and moves the focus to a button needs `preventDefault`, or the same press clicks that button.
- A measure's slider (`bike-geometry.ts`): only the knob takes the finger, the rest of the bar belongs to the page swipe. Never write the range input's value while it slides (the browser then drops its `change`); a slide is stored when the finger lifts.
- The main screen has to fit 390 x 664 and 320 x 568 without scrolling; the picture gives way (`fit`). It is checked by `extras/bike-page`.
- The hint "Drag to turn" lies over the picture of the main screen until the first turn or zoom on the device (`AppData.turned`).
- A tap can put other content in the sheet before its `click` reaches the page, so whether a tap was beside the sheet is decided at the press (`pressed`).
- Geometry is no ring: a row in the system with `measures_after` opens it, Back returns there, and that system stays marked in the bottom bar.
- The fork's row is in Frame or in Suspension, never in both (the `when` of each part in `content/facts.yaml`; the check's rule `system-once`).
- Service is never shown in a system, and a system's rows keep the order of the bundle, so an answer moves none.

## Card screen

- Glass buttons over the 3D view have no blur: a blur over the moving 3D view costs every frame.
- No text inside the 3D view (captions, part tags and notes are hidden by CSS), no floating assistant on a card (it is in Help), no "Needs:" line (the tools screen lists the tools).
- Moving between cards is by swiping the card column only, in every flow: no Next or Back button on a card (screens that are not cards keep theirs). Keys move one card per press, the rest of a tall card first (`moveCard`). The mouse pager is one version that CSS hides on touch. Swipe teaching ends at the first move on the device (`AppData.swiped`).
- A picked answer's solution loops in 3D by itself (`cardParts`); no answer has "Show solution" or "Play again". In text-only mode the solution's captions stand in.
- A tutorial's problem answers are never all in the card: the chip (the card's `question`) opens them in `answerSheet`. A tutorial's progress bar is one bar that glides to its new value: `patchCard` must keep that element.
- In the routine check a problem answer's finding takes the card's place (`finding`, `Card.chosenLead`); a swipe means "Continue". The early result: `stopCheck`, `finishCheck`.
- **Good answer:** the moment is two layers on `<body>` (`startOk`: the dark, the check) with the progress bar lifted between them, so screen updates do not cut it short. Its flight is aimed before it is on the page: Safari fixes an animation's `var()` when it starts.
- **Card column** (`flow.ts`, comment above `COL`): the text box is one snapping scroll column drawn from `Journey.peekBack` / `peekNext`: a tutorial's whole known path, one card each way in a diagnosis and the routine check, so quick swipes in a row are the browser's own scrolling; when it rests on a card k slots away the journey moves k times. From card to card `patchCard` updates the screen in place (`App.render` tries it first): don't rebuild the text box per card, or touchpad gestures stall again. While the column scrolls by itself, rests are ignored (`COL.moving`). Never write `scrollTop` or replace the slots while a finger is down (iOS loses such writes, and quick swipes broke): `fillColumn` waits for the next rest (`COL.pending`). Safari has no `scrollend`: its rest comes 0.35 s after the scroll stops; `extras/quick-swipe` plays that, with scroll writes lost during a touch. Never move a slot itself (transform): it moves its snap point and the column snaps to another card; move its contents. Most e2e journeys run with reduced motion (no smooth scroll); `extras/full-screen` runs with motion.

## App

- **Garage writes:** only `App.run` and `App.act` write to the store, through `commit()` (`Store.apply(journey.garage(), …)`, only when the result changed; it also writes the session back into the bike's sitting). `App.replay` true means a flow is being reproduced: nothing is written, no sitting is adopted, no "saved" toast; `run()` and `changeBike()` reset it. A journey method called without `act()` reaches no garage.
- **Opening a link** (`#r=...`; `main.ts`): the page's `Store` is made over `readOnlyKV` (reads localStorage, writes only to memory), then `App.openLink` replays the recording with `replay = true` and opens it from home. A different content hash, a failed replay or an unreadable link show a toast (a broken link opens home); closing or leaving the first screen of the flow reloads the page without the hash, so the real store takes over. A link pasted into an open tab (`hashchange`) reloads the page too. Keep `pushState` without a URL argument: it keeps `?dev` and the hash.
- **Navigation:** `App.backTarget()` says what Back does on the current screen (null on the main tabs); the arrow, the edge swipe and the browser's back (`popstate`; the app keeps one history entry while it can go back) all call `App.goBack()`. On a card, Back (swipe down, up key, the pager's ⌃, edge swipe) is `Journey.backCard()`: it undoes the card's answer and goes to the previous card.
- **The bike page's 3D view and the bike pictures:** the API is `BikeScene` and `Stage` (`stage/types.ts`) and the doc comments of `ThreeStage.bikePage` and `snapshot` (`stage/three-stage.ts`).
- **Assistant button:** `placeAssistant` moves it out of the way of `PROTECTED` buttons and, where possible, text; add a selector there when a new screen has a button it must not cover. One element serves every screen (`assistantButton` keeps it), so it slides only when its place changes; a new element would slide in from the CSS default.

## Known gaps

- The mark on the bike page's chain stands for every km clock: it also sits on the chain when the gears are due.
- With "Pick a day" on an iPhone the question stays until the date picker closes, as Safari reports every day the wheel passes.
- A turn of the card's 3D view that starts in the first 24 px of the left edge also swipes back.
- The edge swipe works from the first 24 px of the left edge only. Safari on iOS has its own edge swipe there; the app keeps a history entry so that swipe also goes back in the app, and ignores a browser back within 0.7 s of its own swipe. Chrome on Android uses a system gesture the page never sees; it goes through the same history entry.
- Moving between cards works with touch, touchpad and wheel over the text, the keys and the mouse's pager, not over the 3D view and not with a mouse drag. Headless Chrome does not snap after CDP touch events, so the column also settles by itself 0.35 s after a touch ends (`settle`); the e2e test relies on that. No browser test plays the mouse wheel (the emulated phone gets no wheel events).
- Playwright's WebKit has `scrollend`, so `--browser webkit` covers only the column's `scrollend` path; Safari on iOS without it is what `extras/quick-swipe`'s "like Safari" cases play. On Windows its mouse wheel snaps the column a card per tick but fires no `scrollend`, and the journey then stays behind the column.
- A CDP finger that lifts while moving makes Chromium fling on without a snap; where the touches arrive quickly (GitHub's Linux runner) the column rests a card too far. A swipe test's finger stops before it lifts (`extras/quick-swipe`); CPU throttling hides this (it slows the finger, so the fling shrinks).
