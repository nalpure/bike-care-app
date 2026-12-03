# What happens when someone taps an answer

One tap on a card, from the screens through the flow logic to the saved garage and the 3D view. The overview of all parts is the diagram in the [README](../../README.md#how-it-fits-together); the rules for each part are in its `CLAUDE.md`.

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

- **The journey is the state machine.** It knows the card, the answers and the findings; the screens only draw what it says. Every action it receives is logged, which is what a shared link replays.
- **A replay writes nothing.** A page opened from a link replays the recording on a read-only store, so the garage of whoever opens it is never touched.
- **Core knows nothing about notes.** The screens ask core for the steps and the recording, and hand them to the store as plain data.
