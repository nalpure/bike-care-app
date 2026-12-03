# Bike care app

A phone app that helps a beginner find out what is wrong with their bike and fix it, step by step, with a 3D view of the part. Test build: https://bike-care-app.netlify.app/

## How it fits together

```mermaid
flowchart TB
  subgraph src["Source files in git"]
    content["Repair content<br/>content/ · schema/"]
    profiles["Test + demo bikes<br/>profiles/"]
    catalog["3D part names<br/>catalog/3d.ts"]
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

  content & profiles & catalog --> check
  check -. tests flows with .-> core
  check --> bundle
  bundle -->|loaded at start| ui
  ui -->|taps · next screen| core
  ui --> engine --> ls
  ui -->|"what to show, pose"| stage
  catalog --> stage
  models --> parts --> lib -->|loaded at start| stage
  classDef note fill:none,stroke:none,font-style:italic
```

## What happens when a tester taps an answer

```mermaid
sequenceDiagram
  actor U as User
  participant UI as Screens (ui/)
  participant J as Journey (core/)
  participant S as Store (engine/)
  participant V as 3D view (stage/)
  U->>UI: taps an answer
  UI->>J: action (core records it)
  UI->>J: screen()
  J-->>UI: next card
  opt not a replay
    UI->>J: garage()
    J-->>UI: what the garage should hold
    opt changed since the last write
      UI->>S: apply(garage)
      S->>S: write to localStorage
    end
  end
  UI->>V: show(card's 3D view)
  UI-->>U: next card

  opt any time on a screen: tester leaves a note
    U->>UI: saves a note
    UI->>J: describeJourney(), recording()
    J-->>UI: the steps so far, and what a link needs
    UI->>S: addNote(text, link, steps)
    S->>S: write to localStorage
  end
```
