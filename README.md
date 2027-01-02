# Bike care app

A phone app that helps a beginner find out what is wrong with their bike and fix it, step by step, with a 3D view of the part.

**[Open the live demo](https://bike-care-app.netlify.app/)** (test build, best on a phone)

[![CI](https://github.com/nalpure/bike-care-app/actions/workflows/ci.yml/badge.svg)](https://github.com/nalpure/bike-care-app/actions/workflows/ci.yml)

<p align="center">
  <img src="docs/media/quick-check.gif" width="320" alt="The quick check's three checks: the rear derailleur and the chain are answered as fine, and each time a check mark flies into the progress bar; then the test ride of the gears">
</p>

<p align="center">
  <img src="docs/media/intro-rear-gears.png" width="250" alt="The intro of the tutorial Adjust the rear gears: 20 to 30 minutes, 10 steps, difficulty 2 of 3, and a Start button">
  <img src="docs/media/card-limit-screw.png" width="250" alt="Setting the outer limit: a close-up of the derailleur, with the upper wheel and the chain marked in colour">
  <img src="docs/media/card-cable-tension.png" width="250" alt="Setting the cable tension: the chain marked in colour from the sprockets to the chainring">
</p>

## What it does

- **Starts with a diagnosis.** You say what is wrong and answer a few questions; the app finds the cause.
- **Leads to the tutorial for your bike.** The diagnosis and the details of your bike (gears, handlebar, how you can hold it) pick the right tutorial. Its steps, tools and 3D bike fit your bike, not a generic one.
- **Interactive, not a manual.** One card at a time, each with a 3D view of the part that moves to show what to do. You answer what you see, and the app tells you what it means and what to do next.
- **Keeps a garage** of your bikes with their findings and to-dos.

## Under the hood

- **Vanilla TypeScript, no UI framework.** The screens are plain DOM, built with Vite into a static site. There is no backend; the garage lives in `localStorage`.
- **A 3D bike drawn from the facts you give it** (gears, handlebar and so on) with three.js. Real part shapes come from a CC BY model that a build step splits and simplifies into one glTF library.
- **Animations are data.** Each clip is keyframes per part, typed and checked by the compiler; the repair content only names the clip.
- **Phone-first interaction.** The text is a snapping card column that works with touch, touchpad and wheel. An edge swipe goes back and is tied to the browser history.
- **Repair knowledge is data.** It is all YAML. A build tool validates it and walks every flow before anything ships, and the app itself contains no repair text.
- **Shareable screens.** A link opens a flow read-only on the exact screen it was copied from.
- **Tested.** Unit tests (Vitest), browser tests (Playwright), and tests that enforce the boundaries between the parts below.

## How it fits together

```mermaid
flowchart TB
  subgraph src["Source files in git"]
    content["Repair content<br/>content/ · schema/"]
    profiles["Test + demo bikes<br/>profiles/"]
    catalog["3D part names<br/>catalog/3d.ts"]
    icons["Tool icons<br/>catalog/icons.ts"]
    models["3D source models<br/>assets-src/"]
  end

  subgraph build["Build (Node)"]
    check["Content check<br/>tools/"]
    parts["Parts tools<br/>npm run parts*"]
  end

  bundle[("bundle.json<br/>all content, one file")]
  lib[("Parts library<br/>player/public/parts/")]

  subgraph app["Runs in the browser"]
    ui["Screens<br/>player/src/ui/"]
    core["Flow logic<br/>core/"]
    engine["Garage<br/>player/src/engine/"]
    stage["3D view · three.js<br/>player/src/stage/"]
    ls[("localStorage")]
  end

  content & profiles & catalog & icons --> check
  check -. tests flows with .-> core
  check --> bundle
  bundle -->|loaded at start| ui
  ui -->|taps · next screen| core
  ui --> engine --> ls
  ui -->|"what to show, pose"| stage
  catalog --> stage
  icons -. "tools screen, not yet" .-> ui
  models --> parts --> lib -->|loaded at start| stage
```

The 3D view never reads the content bundle; it gets plain scene data from the screens. One tap, step by step: [docs/architecture/tap-flow.md](docs/architecture/tap-flow.md).

## Run it

```
npm install
npm run dev        # the app; content errors show in the terminal and the browser
npm run check      # validate all repair content
npm test           # unit tests
npm run test:e2e   # browser tests
npm run build      # static build in dist/
```

## Status

A test build. The repair steps are unverified drafts, not tested mechanics, and the app says so when it starts. Shop search and the assistant are placeholders.

## Credits

3D parts: "Rigid Bike [Touring Bike]" (https://skfb.ly/pAzTT) by Mohamed Farhan, licensed under [Creative Commons Attribution 4.0](http://creativecommons.org/licenses/by/4.0/); "fv1 - HARDTAIL by FEHE" (https://grabcad.com/library/fv1-hardtail-by-fehe-1) by fehe, used with the creator's written permission; "Roadbike / Bicycle Canyon Endurace CF" (https://skfb.ly/oUH9B) by mmaarriioo, licensed under [Creative Commons Attribution 4.0](http://creativecommons.org/licenses/by/4.0/). Changed: split into parts, simplified, re-oriented. The rigid fork is modelled on the one of "Road Bike" (https://sketchfab.com/3d-models/road-bike-cb03b0657fbc4693b59194124ba713db) by tanity, licensed under [Creative Commons Attribution 4.0](http://creativecommons.org/licenses/by/4.0/); redrawn, no part of the model is included.

## License

Copyright © 2026 Benedikt Schenk. All rights reserved. The source is public to read, not to reuse; see [LICENSE](LICENSE). The 3D parts keep their own licence, credited above.
