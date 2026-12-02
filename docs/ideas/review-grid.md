> **Removed on 2026-12-01** by the commit "Review system removed: no review units, ledger, flow files, card links; ...". Restore from tag `archive/review-system` (it holds `reviews/`, the review tools and their tests). The per-flow reading files came back as `npm run read` (`build/read/`, no sign-off, hash or card links).

# The review grid: ideas, not built yet

Written 2026-11-30, at the end of a planning session for part 1b of the restructure. **Nothing here is built.** The owner stopped the work before any code was written, so that the open questions can be settled once more tutorials exist. This file collects what was worked out, so that the next person (the owner or an agent) can start from it.

The task as the owner first wrote it: [prompts/1b.md](../../prompts/1b.md). It is a local file and not in git; its main points are repeated below.

## What the owner wants

The owner wants to review a flow (a tutorial, a diagnosis or the routine check) on a laptop and quickly see that it looks right for every kind of bike, every way of holding the bike (in a stand, hanging, upside down, on its wheels) and every set of tools, **without clicking through the screens one by one**. In the owner's words, that is "the main idea".

The prompt asked for:

- **The page:** a developer page (only with `?dev`) that shows one flow as four to six phone screens side by side, each with live 3D.
- **One Next:** a single Next button moves every column one screen on.
- **Lining up:** a column waits, dimmed, while its next screen is one the other columns still have to reach. Then the columns line up again. A column whose flow ends early stays on its end screen.
- **Phase screens count:** the screens before the cards (position, facts, save offer, tools and parts, holding) count as screens like cards.
- **Tapping a problem:** a tap on a problem in one column shows its fix and plays its animation there. That column then follows its own path until it lines up with the others again.
- **Where the columns come from:** the test-bike variants in the dev bundle. By default, one test bike in every holding option, with a dropdown for the other test bikes.
- **Phones:** on a phone, the same link opens a single column.

## What already exists to build on

- **Test bikes:** they live in `profiles/*.yaml`. Each one has facts, answers to questions and tools, and the tools are there for testing only.
- **Variants:** a variant is one test bike in one holding option and one position. The build makes them for every flow (`tools/lib/variants.ts`). Only the dev server's bundle carries them (`bundle.variants`, made by `npm run dev`), never the test build.
- **The walker:** `core/walk.ts` walks a variant through a flow the way its owner would tap. With `defaults: true` it taps the "everything is fine" answer wherever a card needs a tap. `walkToCard` uses it to open a card link from the review files (`reviews/flows/<flow>.md`).
- **Recordings:** `Journey.recording()` and `Journey.replay()` (`core/journey.ts`) reproduce any screen of any flow. The app opens one read-only from a link (`#r=…`, see `App.openLink` in `player/src/ui/app.ts`).
- **The shared 3D renderer from part 4a:** one `StageRenderer` (`player/src/stage/renderer.ts`) draws several 3D views on one page. `player/stage-dev.html` shows two bikes this way.

What the walker gave at the time of writing, with the "everything is fine" taps:

| Flow | Variants in the dev bundle | How the columns differ |
| --- | --- | --- |
| adjust-rear-shifting (tutorial) | 12 = 3 test bikes × 4 holding options | The holding cards differ (clamp in stand / hang / turn upside down / park). On its wheels, "ride to the smallest sprocket" replaces "shift to …" and there is no take-down card. The bikes differ in how many questions come first. |
| gears-shift-badly (diagnosis) | 3 test bikes | The same three cards. Two bikes are first asked questions the third already knows. |
| routine-check | 4 test bikes | The hub-gear bike sees only the chain card; the others see three cards. |

## Idea 1: the live grid (as in the prompt)

### How the columns line up

This was worked out and checked against the real content above.

- **Where each column stands:** the column's journey (its recording) is copied and walked on to the end with the "everything is fine" taps. That gives the screens still ahead of it.
- **What makes two screens "the same":** each screen gets a key. For a card, its flow and id (plus front or rear). For a question, the fact it asks. For a choice, the choice's id. For any other screen, its kind. A key that comes up more than once gets a count, so the second time a card appears does not line up with the first.
- **Next:** a column moves on unless its next screen comes later, not next, on another column's path. In that case it waits, dimmed.
- **No deadlock:** if every column would wait (their paths cross), all of them move on.
- **End screens:** a column on its end screen (done, job, to-do, exit, shop, not covered) stays there.
- **The result on adjust-rear-shifting:** the four holding cards show side by side in one row. Later, the "on its wheels" column waits at the test ride while the other three take the bike down, and then all four meet at the test ride.

### How to put several phone screens on one page: iframes or one page

**Option A: each column is an iframe that runs the unchanged app.** The page loads `index.html?dev#r=<recording>` once per column.

- *For:* each column looks exactly like the phone, with no change to the app's screens.
- *Against:* each column has its own 3D (WebGL) context and loads three.js and the parts library (357 kB, cached). Browsers allow about 16 3D contexts per page; 4 to 6 columns are fine.
- *Against:* the shared renderer from part 4a is not used.

**Option B: one page, several copies of the app, one shared 3D renderer (part 4a).** The app can't run several times on one page today, and making it so would mean changing it in many places:

- The card column (the scrolling text box in `player/src/ui/flow.ts`, `COL`) keeps its state in one module-wide object.
- `App` listens to the whole window: keys, the browser's back button, history entries, resize, the edge swipe.
- The CSS switches to the landscape layout by the window width (`@media (min-width: 860px)` in `player/src/styles.css`). On a laptop every column would show the landscape layout, not the phone one.
- Pop-ups, the toast and the assistant button use `position: fixed`, so they would escape their column.

Option B is worth it only if a page must show many 3D views at once (well over 10), for example a live picture page.

Recommended in the session: Option A.

### Details for Option A

These were found while challenging the plan:

- **Don't let the walker move a column.** Never run the walker on a frame's live journey: the walker acts on the journey, so the column would jump to its end. Read the frame's recording (plain data), replay a copy on the grid page, and walk the copy.
- **A small core change.** For this, `walk()` in `core/walk.ts` needs an optional existing journey to continue from. That is about 3 lines. Don't split the function, because other parts add screen kinds to the same switch.
- **Frames report their moves.** A frame tells the grid about every move of its own: a tap, or a scroll to another card, which also moves the journey. The simplest way: in frame mode `App.act` posts a message to the grid page.
- **The arrow keys.** After a click into a frame, the keyboard focus stays there, so the frame must pass → on to the grid.
- **Back on the first screen.** In a frame opened from a link, Back on the first screen reloads the frame onto the home screen (`leaveReplay`). Frame mode must stop that, and must always use the read-only store so a frame never writes the garage.
- **Size.** Show the frames at phone width (360 to 390 px) and as tall as the window, with horizontal scrolling. Shrinking six phones to fit makes the text unreadable.
- **Phones.** Tell a phone from a narrow laptop window with `matchMedia('(pointer: coarse)')` plus the width, not by the width alone.
- **Browser test.** A browser test needs the dev server, because only its bundle carries the variants. Keep the test small: Next moves every column, → works after a click into a frame, a phone opens one column.

Estimate: about 600 lines including tests, almost all in `player/`, plus the 3-line core change.

## Idea 2: columns that cover every walkthrough (the owner's idea, open)

Instead of a fixed list of test bikes, the columns would be **every different walkthrough of the flow**, each played by a test bike that produces it.

- **Facts:** only facts the flow asks about, and only answers it accepts. Bikes it declines ("not covered yet") are left out.
- **Holding options:** they count as part of a walkthrough, as before.
- **Tools:** a dropdown above the grid sets the tools for all columns, so tools do not multiply the columns. For example: all tools the flow names / none / all but one. In the grid, it replaces the test bikes' own tools.
- **Missing test bikes:** when no test bike produces a walkthrough, its column says so and lists the fact values a new test bike in `profiles/` needs.

The benefit: the test bikes become the overview of which kinds of bikes are covered.

**Method (tried in a probe):**

1. Start the flow on an empty bike.
2. At every question, branch into every answer the fact allows. At every choice, and at the position question (front or rear), branch into every option.
3. Answer the tools screen from the dropdown, and tap "everything is fine" on every card.
4. Drop the branches that end on "not covered yet".

A test bike matches a walkthrough when its facts (or its answers) give the same value for every fact asked. The function would belong next to the walker in `core/`, so the build could use it too.

**Why it waits:** how many walkthroughs there are depends on what counts as "different", and only a few flows exist so far. The owner wants to decide once more tutorials exist. The numbers at the time of writing:

| Rule | adjust-rear-shifting | gears-shift-badly | routine-check |
| --- | --- | --- | --- |
| A. every combination of answers is its own walkthrough | 12 (3 barrel-adjuster places × 4 holding options) | 1 | 5 (gear type: derailleur, hub gear, gearbox, single speed, "check later") |
| B. combinations that show the same cards and words are merged | 4 (the barrel place only changes the 3D drawing) | 1 | 3 |

- *A for:* simple, and catches differences that only show in 3D. *A against:* can grow fast when a flow asks many facts.
- *B for:* fewer test bikes. *B against:* misses 3D-only differences such as where the barrel adjuster is drawn.

Under rule A, the test bikes at the time of writing cover all 3 barrel places of the tutorial. In the routine check, gearbox, single speed and "check later" have no test bike.

Still open:

- Rule A or B, or something in between.
- Does an "I'll check later" answer that does not end the flow count as its own walkthrough?
- Should the missing walkthroughs also be listed outside the app, in the flow's review file or in `build/report.md`? That part belongs to the build tool (`tools/`).

## Idea 3: a static picture page

A command, for example `npm run grid-sheet -- <flow>`, would use Playwright, which is already used for the browser tests (`player/e2e/`), to:

1. start the dev server and open the grid;
2. press Next until every column has ended, photographing each column after every step;
3. write one HTML page: a row per step, a column per variant, blank cells where a column waits, and outlines where a cell differs from its neighbours.

- *For:* the whole flow on one scrollable page, so the owner scrolls instead of clicking. It reuses the live grid and needs about 80 lines.
- *Against:* the pictures are stills without animation, they take a minute or two to make, and they sit in `scratch/` until made again.
- *Could include the fixes:* one extra row per problem button, as if it had been tapped. That shows everything without clicking, but the page grows a lot.

A version made inside the browser, by copying each frame's page code, was considered and rejected. The card column is a scrolling box with the previous, current and next card in it, and a copy loses its scroll position, so every picture would show the previous card. It would also need the shared renderer inside each frame to read the 3D pixels.

## Idea 4: a Play button

The live grid would press Next by itself every few seconds.

- *For:* about 15 lines, and the 3D stays live.
- *Against:* you watch it in real time and can't scroll back.

## Idea 5: pictures only, live on demand

Instead of the live grid, the picture page from idea 3, where clicking a cell opens that exact screen live in a side panel (its `#r=` link).

- *For:* about half the code of the live grid, and no driving of frames from the outside.
- *Against:* drops the prompt's "one Next for all, with live 3D in every column".

## The owner's answers so far (2026-11-30)

- **Overview:** the owner chose "Next only" when asked how to see a whole flow at once, and does not want the picture page (idea 3) for now.
- **Tools:**
  - The test bikes may keep their tools, for testing.
  - In the app, tools should be decided by the user every time and not stored. Today the app stores one tool list for the whole garage (`store.data.tools` in `player/src/engine/store.ts`), and `docs/architecture/content-model.md` describes them as owned tools. That is a design question for another session.
- **What the grid shows:** the owner cares about every variation of a flow that changes what the user sees: the facts asked first, tools second, as a dropdown. That is idea 2, waiting for more tutorials.
- **Start:** all of it waits. Nothing is to be built until the owner restarts this task.

## Found on the way

- At the time of writing, the tutorial still asks how to hold the bike even when a work stand is among the tools, and it offers "in a stand" without one. `docs/architecture/content-model.md` ("Phases") says owning the stand skips the question. Parts D2a and D2b of the restructure work on the phases; check there before treating it as a bug.
