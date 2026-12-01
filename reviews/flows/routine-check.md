# Routine check

> Test build. The repair steps are unverified drafts and were not checked by a mechanic.

<sub>Unit `flow:check:routine-check` · hash `6613fa67ea98` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Everything read in this flow, in its order: questions, run choices, each branch, every card in full where it first appears (later by name), and the exits.
Under each card: the profile journeys that show it, and a link that opens it in the dev app (`npm run dev`). Neither counts in the hash.

- Questions, in this order, each only when not yet known and a path ahead reads it: `drive.gear_type`

### Question `drive.gear_type`

"Which gears does your bike have?" / "Welche Schaltung hat dein Fahrrad?"

<sub>Label on the bike sheet: Gears / Schaltung</sub>

Help behind "?": Look at the rear wheel. Chain and derailleur: several sprockets, and below them a part that guides the chain. Hub gear: one sprocket, and a thick hub in the middle of the wheel. Gearbox: one sprocket at the rear, and a box at the pedals. One gear only: one sprocket, and no shifter. / Schau dir das Hinterrad an. Kettenschaltung: mehrere Ritzel und darunter ein Teil, das die Kette führt. Nabenschaltung: ein Ritzel und eine dicke Nabe in der Mitte des Rads. Getriebe: hinten ein Ritzel und ein Kasten an den Pedalen. Nur ein Gang: ein Ritzel und kein Schalthebel.

- `derailleur`: Chain and derailleur / Kettenschaltung
- `hub_gear`: Hub gear / Nabenschaltung
- `gearbox`: Gearbox at the pedals / Getriebe an den Pedalen
- `single_speed`: One gear only / Nur ein Gang
- I'll check later (unknown)

<sub>Picture set: rear-gear-types</sub>

## Checks

Every state that leads to a job or a diagnosis becomes a to-do item. Inspections that do not apply to the bike are skipped.

### 1. Look at the rear derailleur · `derailleur-alignment`

<sub>inspection · 1 min</sub>

Stand behind the bike and look at the rear derailleur, the part below the sprockets that guides the chain.

<sub>Only when drive.gear_type is derailleur.</sub>

> **Why:** A bent derailleur or hanger holds the chain out of line with the sprockets. Then the chain cannot move cleanly from one sprocket to the next, and no adjusting can fix that.
>
> **How:** The hanger is the small metal tab that holds the derailleur to the frame. Looking from behind, the small toothed wheels should be in line with the sprockets. A small bend is hard to see, so look for a lean or a twist.

<sub>3D: focus derailleur_hanger · show rear_derailleur, cassette, rear_end · view hanger_from_behind</sub>

Animation: "A bent hanger tilts the derailleur" (clip hanger-bend)

- [ ] **It hangs straight down, in line with the sprockets** <sub>`straight`</sub> — The derailleur does not look bent. → ok
- [ ] **It leans towards the spokes, or looks twisted** <sub>`crooked`</sub> — The derailleur or the part that holds it may be bent. → to-do **Have the rear gears checked** (do_not_ride)

<sub>Reached by: `city-derailleur-no-stand/routine-check-slow-shifting`, `road-bike-stand/routine-check-dirty-chain`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=routine-check/derailleur-alignment@city-derailleur-no-stand) · test bike `city-derailleur-no-stand`</sub>

### 2. Look at the chain · `chain-condition`

<sub>inspection · 1 min</sub>

Look at the chain below the pedals. Turn the pedals backwards slowly to see all of it.

<sub>Only when drive.gear_type is derailleur or hub_gear or gearbox or single_speed.</sub>

> **Why:** A dry, rusty or dirty chain moves stiffly and wears the sprockets faster. Shifting gets slow and noisy even when the derailleur is set well.
>
> **How:** A clean chain is metal-coloured with a light shine of oil. A dry chain looks dull, with orange-brown spots. A dirty chain has black grit that you can see or feel on the links.

<sub>3D: focus chain · view chain_close</sub>

Animation: "Turn the pedals backwards" (crank rotate, backward, slowly, two full turns)

- [ ] **Clean, with a thin film of oil** <sub>`clean`</sub> — The chain looks cared for. → ok
- [ ] **Dry, rusty, or it squeaks** <sub>`dry-or-rusty`</sub> — The chain needs cleaning and oil. If the gears still shift badly afterwards, check again. → to-do **Clean and oil the chain** (soon)
- [ ] **Black and gritty** <sub>`dirty`</sub> — The chain needs cleaning and oil. If the gears still shift badly afterwards, check again. → to-do **Clean and oil the chain** (soon)

<sub>Reached by: `city-derailleur-no-stand/routine-check-slow-shifting`, `road-bike-stand/routine-check-dirty-chain`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=routine-check/chain-condition@city-derailleur-no-stand) · test bike `city-derailleur-no-stand`</sub>

### 3. Test ride the gears · `shift-test-ride`

<sub>inspection · 3 min</sub>

Ride slowly on a quiet, flat path. Use only the right shifter and change one gear at a time, all the way up and down. Every gear should change quickly and run quietly.

<sub>Only when drive.gear_type is derailleur.</sub>

<sub>Needs riding.</sub>

> **Why:** Gears can look right while the bike stands and still misbehave under the force of pedalling. A ride shows how the chain really behaves, and in which direction it is slow.
>
> **How:** Pedal lightly while you shift. A hard push on the pedals makes any chain shift badly. Note whether the trouble comes going to easier gears, the bigger sprockets, or to harder gears, the smaller sprockets.

<sub>3D: focus chain · show bike · view drive_side</sub>

Animation: "Shift one gear at a time while you ride" (clip shift-test-ride)

**Slow or rattling?** <sub>In tutorials "Every gear changes quickly and runs quietly" has no button; Next means it.</sub>

- [ ] **Slow or rattling when shifting to easier gears** <sub>`slow-to-bigger`</sub> — The chain is slow to climb to the bigger sprockets, the easier gears. → to-do **Adjust the rear gears** (soon)
- [ ] **Slow or rattling when shifting to harder gears** <sub>`slow-to-smaller`</sub> — The chain is slow to drop to the smaller sprockets, the harder gears. → to-do **Adjust the rear gears** (soon)
- [ ] **Every gear changes quickly and runs quietly** <sub>`fine`</sub> — The rear gears shift well. → ok

<sub>Reached by: `city-derailleur-no-stand/routine-check-slow-shifting`, `road-bike-stand/routine-check-dirty-chain`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=routine-check/shift-test-ride@city-derailleur-no-stand) · test bike `city-derailleur-no-stand`</sub>

## Test bikes

The variants of this flow (dev server bundle; card links and the review grid use them). Each walks with default taps: the first good answer on a card that needs one.

- `city-derailleur-no-stand`: no to-do items
- `e-trekking-hub-gear`: no to-do items
- `road-bike-stand`: no to-do items
- `unknown-bike`: no to-do items
