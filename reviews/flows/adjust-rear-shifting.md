# Tutorial: Adjust the rear gears

> Test build. The repair steps are unverified drafts and were not checked by a mechanic.

<sub>Unit `flow:tutorial:adjust-rear-shifting` · hash `ecc31584d8c8` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Everything read in this flow, in its order: questions, run choices, each branch, every card in full where it first appears (later by name), and the exits.
Under each card: the profile journeys that show it, and a link that opens it in the dev app (`npm run dev`). Neither counts in the hash.

## Before the first step

- Questions, in this order, each only when not yet known and a path ahead reads it: `drive.gear_type`, `drive.shifting`, `drive.barrel_adjuster`
- Run choices: `hold_bike`
- Difficulty 2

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

### Question `drive.shifting`

"How is your rear derailleur shifted?" / "Wie wird dein Schaltwerk geschaltet?"

<sub>Label on the bike sheet: Shifting / Schaltart</sub>

Help behind "?": Follow the shifter on the right of the handlebar to the rear derailleur. A thin cable in a housing means it shifts with a cable. A wire with a plug, or no wire at all, means it shifts electronically. / Folge dem Schalthebel rechts am Lenker bis zum Schaltwerk. Ein dünner Zug in einer Hülle heißt: Es schaltet mit einem Zug. Ein Kabel mit Stecker, oder gar kein Kabel, heißt: Es schaltet elektronisch.

- `mechanical`: With a cable / Mit einem Schaltzug
- `electronic`: Electronically / Elektronisch
- I'll check later (unknown)

<sub>Picture set: shifting-types</sub>

### Question `drive.barrel_adjuster`

"Where is the barrel adjuster?" / "Wo ist der Zugeinsteller?"

<sub>Label on the bike sheet: Barrel adjuster / Zugeinsteller</sub>

Help behind "?": A small ribbed knob where the gear cable goes in. Look at the rear derailleur, then where the gear cable leaves the right shifter. If there is one at both, pick either. If you find none, follow the gear cable from the right shifter to the rear derailleur: on some bikes the barrel adjuster sits in the cable itself, often near the handlebar. / Ein kleiner geriffelter Knopf, wo der Schaltzug hineingeht. Schau am Schaltwerk nach, dann dort, wo der Schaltzug den rechten Schalthebel verlässt. Wenn an beiden Stellen einer ist, wähle einen davon. Wenn du keinen findest, folge dem Schaltzug vom rechten Schalthebel bis zum Schaltwerk: An manchen Fahrrädern sitzt der Zugeinsteller im Zug selbst, oft nahe am Lenker.

- `derailleur`: At the derailleur / Am Schaltwerk
- `shifter`: At the shifter / Am Schalthebel
- `inline`: On the cable / Im Schaltzug
- <sub>No "I'll check later": the user picks one of the answers (allow_unknown: false).</sub>

<sub>Asked with the 3D view; a flow lists it after its plain questions.</sub>

<sub>3D: focus rear_barrel, front_barrel · show bike · view barrel_adjuster_close</sub>

Animation: "A small ribbed knob you can turn by hand, where the gear cable goes in. Often at the rear derailleur or where the cable leaves the right shifter. On drop bars it can sit in the cable near the handlebar." (clip barrel-tour)

### Run choice `hold_bike`

"How will you hold the bike while you work?"

<sub>Options this job offers: `stand`, `hang`, `upside_down`, `ground`.</sub>

- **In a work stand** <sub>`stand`, recommended, needs Bike work stand</sub>
  - The easiest way. The rear wheel turns freely and the bike cannot fall.
  - ⚠ Heavy bikes, such as e-bikes, can be too heavy for a small stand. Check the stand's maximum load.
- **Hanging from a hook or a rope** <sub>`hang`, needs Strong hook or rope that can carry the bike</sub>
  - The rear wheel hangs free, so you can turn the pedals by hand.
  - ⚠ The hook or rope must carry the whole bike. A heavy bike can fall and hurt you.
- **Upside down, on saddle and handlebar** <sub>`upside_down`</sub>
  - Needs no tools. The rear wheel turns freely.
  - ⚠ Turning a heavy bike over can hurt you. Ask someone to help.
- **On its wheels, and test with short rides** <sub>`ground`</sub>
  - Needs no tools, but takes longer. You adjust while the bike stands and test by riding.

## Bikes covered

From job `adjust-rear-shifting` (content/jobs/adjust-rear-shifting.yaml). Covers bikes where drive.gear_type is derailleur and drive.shifting is mechanical. Any other bike ends at the first match:

- when drive.gear_type is hub_gear → **EXIT, not covered**: "Hub gears are not covered yet. They are adjusted differently from gears with a derailleur."
- when drive.gear_type is gearbox → **EXIT, not covered**: "Gearboxes at the pedals are not covered yet."
- when drive.gear_type is single_speed → **EXIT, not covered**: "Your bike has only one gear, so there are no gears to adjust. If the chain is loose, skips or clunks, a shop can help."
- when drive.gear_type is unknown → **EXIT, not covered**: "We need to know what kind of gears your bike has. Look at the rear wheel and come back."
- when drive.shifting is electronic → **EXIT, not covered**: "Electronic shifting is not covered yet. It is adjusted with the maker's app or buttons, not with a cable."
- when drive.shifting is unknown → **EXIT, not covered**: "We need to know whether your gears use a cable. Look at the right shifter and come back."

## Branches

Evaluated top to bottom; the first match wins.

- when choice.hold_bike is stand or hang or upside_down → case `wheel-free`
- when choice.hold_bike is ground → case `test-rides`

## Case `wheel-free` (stand · hang · upside_down)

Time of the complete path: 24 min (stand), 25 min (hang), 24 min (upside_down)

### 1. procedure `hold-bike` <sub>apart: nothing</sub>

- when choice.hold_bike is stand: Clamp the bike in the stand · `clamp-in-stand` (+bike_in_stand)
- when choice.hold_bike is hang: Hang the bike up · `hang-bike` (+bike_hung)
- when choice.hold_bike is upside_down: Turn the bike over · `turn-upside-down` (+bike_upside_down)

#### Clamp the bike in the stand · `clamp-in-stand`

<sub>action · 2 min</sub>

Clamp the seat post in the stand so the rear wheel hangs free. With a heavy bike, ask someone to help you lift it.

> **Why:** With the rear wheel free you can turn the pedals by hand and watch the chain and derailleur, which is how the gears are set. A stand also keeps both of your hands free.
>
> **How:** Close the clamp until the bike no longer moves when you push it gently. Check that it holds before you let go.

Tools. Needed: Bike work stand. Helpful: none.

<sub>3D: focus stand_clamp, seat_post · view whole_bike</sub>

Animation: "Close the clamp around the seat post" (stand_clamp rotate, clockwise, until the bike sits firm)

<sub>State: sets bike_in_stand</sub>

<sub>Reached by: `road-bike-stand/chain-falls-off-on-test-ride`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/clamp-in-stand@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

#### Hang the bike up · `hang-bike`

<sub>action · 3 min</sub>

Hang the bike by the front of its saddle from a strong hook or rope, so the rear wheel is off the ground, and check that it hangs firmly before you let go. Never use thin string or a coat hook: it can break, and the bike falls.

> **Why:** With the rear wheel off the ground you can turn the pedals by hand and shift, without a stand. A bike that falls can hurt you and bend the derailleur.
>
> **How:** The front of the saddle is the narrow end that points to the handlebar. Let the hook or rope take the weight there, and give the bike a gentle tug while you still hold it.

Tools. Needed: Strong hook or rope that can carry the bike. Helpful: none.

<sub>3D: focus saddle, rear_wheel · view whole_bike</sub>

Animation: "Lift the rear of the bike onto the hook" (bike pull, up, until the rear wheel is off the ground)

<sub>State: sets bike_hung</sub>

<sub>Reached by: no profile journey</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/hang-bike@city-derailleur-no-stand/hang) · test bike `city-derailleur-no-stand/hang`</sub>

#### Turn the bike over · `turn-upside-down`

<sub>action · 2 min</sub>

Lay a soft mat on the floor and turn the bike over onto its saddle and handlebar. With a heavy bike, ask someone to help.

> **Why:** Upside down, the rear wheel is free of the ground, so you can turn the pedals by hand and shift. It works when you have no stand or hook.
>
> **How:** The mat keeps the saddle and handlebar from being scratched. Turn the bike slowly, and make sure nothing presses on the derailleur or the cables when it lands.

Tools. Needed: none. Helpful: Soft mat or old blanket.

<sub>3D: focus saddle, handlebar · view whole_bike</sub>

Animation: "Turn the bike over onto the mat" (bike rotate, half a turn)

<sub>State: sets bike_upside_down</sub>

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/turn-upside-down@city-derailleur-no-stand/upside_down) · test bike `city-derailleur-no-stand/upside_down`</sub>

### 2. Shift to the hardest gear · `shift-to-smallest-sprocket` · action <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>action · 1 min</sub>

Turn the pedals forward by hand and use the right shifter until the chain sits on the smallest sprocket, the hardest gear.

> **Why:** A limit screw is set by testing the end of the derailleur's range, so the chain must be at that end first. The smallest sprocket is the outer end.
>
> **How:** The chain only moves to another sprocket while the pedals turn forward. Turn the pedals with one hand and shift with the other. When the shifter will not go further, the chain is as far as it can go.

<sub>3D: focus chain · show drivetrain · view drive_side</sub>

Animation: "Shift while the pedals turn" (clip shift-to-smallest)

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/shift-to-smallest-sprocket@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 3. Set the outer limit (H screw) · `check-high-limit` · check <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>check · 3 min</sub>

The chain is on the smallest sprocket. Look from directly behind the bike: the upper of the two small toothed wheels on the derailleur should be in line with the smallest sprocket.

> **Why:** The H screw stops the derailleur from moving too far to the outside. Too far out, the chain can fall off the smallest sprocket and jam. Too far in, the chain cannot sit cleanly on that sprocket.
>
> **How:** Look from directly behind, so you can compare the toothed wheel and the sprocket on one line. Turning the H screw clockwise moves the wheel towards the spokes, counterclockwise away from them. A quarter turn moves it only a little, so look again after each turn.

Tools. Needed: none. One of these, depending on your part: A tool for the small screws on the rear derailleur. Helpful: none.

<sub>3D: focus upper_pulley, smallest_sprocket, h_screw · show rear_derailleur, derailleur_hanger, cassette, chain, chainring · view derailleur_from_behind</sub>

**Not in line?**

- [ ] **Further out, away from the spokes** <sub>`too-far-out`</sub> → The chain can fall off the outside and jam. With the screwdriver or hex key, turn the screw marked H clockwise a quarter turn at a time, until the toothed wheel is in line.
  - Show solution: "Turn the H screw clockwise a quarter turn" (h_screw rotate, clockwise, a quarter turn)
- [ ] **Further in, towards the spokes** <sub>`too-far-in`</sub> → The chain rattles or jumps to a bigger sprocket. With the screwdriver or hex key, turn the screw marked H counterclockwise a quarter turn at a time, until the toothed wheel is in line. If it does not move, stop turning: the cable holds it, and a later step sets the cable.
  - Show solution: "Turn the H screw counterclockwise a quarter turn" (h_screw rotate, counterclockwise, a quarter turn)
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`, `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/check-high-limit@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 4. Shift to the easiest gear · `shift-to-largest-sprocket` · action <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>action · 1 min</sub>

Turn the pedals slowly by hand and shift one gear at a time until the chain sits on the largest sprocket, the easiest gear. If the derailleur moves past it towards the spokes, stop turning the pedals at once.

> **Why:** The inner limit is checked with the chain on the largest sprocket, the other end of the derailleur's range. If the L screw is set too far in, the chain can go past this sprocket, which is why you shift slowly.
>
> **How:** The largest sprocket is the one nearest the spokes. Turn the pedals forward only, and wait until the chain has settled on each sprocket before the next shift.

<sub>3D: focus largest_sprocket, chain · show drivetrain · view drive_side</sub>

Animation: "Shift one gear at a time" (clip shift-to-largest)

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/shift-to-largest-sprocket@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 5. Set the inner limit (L screw) · `check-low-limit` · check <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>check · 3 min</sub>

The chain is on the largest sprocket. Look from directly behind the bike: the upper of the two small toothed wheels on the derailleur should be in line with the largest sprocket.

> **Why:** The L screw stops the derailleur from moving too far towards the spokes. Too far in, the chain can fall off the largest sprocket into the spokes and lock the wheel. Too far out, the chain cannot climb fully onto that sprocket.
>
> **How:** Look from directly behind, so you can compare the toothed wheel and the sprocket on one line. Turning the L screw clockwise moves the wheel away from the spokes, counterclockwise towards them. A quarter turn moves it only a little, so look again after each turn.

Tools. Needed: none. One of these, depending on your part: A tool for the small screws on the rear derailleur. Helpful: none.

<sub>3D: focus upper_pulley, largest_sprocket, l_screw · show rear_derailleur, derailleur_hanger, cassette, chain, chainring · view derailleur_from_behind</sub>

**Not in line?**

- [ ] **Further in, towards the spokes** <sub>`too-far-in`</sub> → The chain can fall into the spokes. With the screwdriver or hex key, turn the screw marked L clockwise a quarter turn at a time, until the toothed wheel is in line.
  - Show solution: "Turn the L screw clockwise a quarter turn" (l_screw rotate, clockwise, a quarter turn)
- [ ] **Further out, away from the spokes** <sub>`too-far-out`</sub> → The chain rattles or slips off the largest sprocket. With the screwdriver or hex key, turn the screw marked L counterclockwise a quarter turn at a time, until the toothed wheel is in line.
  - Show solution: "Turn the L screw counterclockwise a quarter turn" (l_screw rotate, counterclockwise, a quarter turn)
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`, `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/check-low-limit@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 6. Double-check the inner limit · `check-low-limit-by-hand` · safety check <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>safety check · 2 min</sub>

Push the rear derailleur by hand towards the spokes, as far as it goes. Look from behind: the upper toothed wheel should stay in line with the largest sprocket.

> **Why:** This is the safety check for the inner limit. A chain that shifts well does not show where the derailleur would stop if it were pushed further in. A chain that goes past the largest sprocket can fall into the spokes and lock the rear wheel.
>
> **How:** Push the derailleur body with one hand, firmly but without force, and hold it there while you look from behind. The L screw should stop it before the toothed wheel passes the largest sprocket.

Tools. Needed: none. One of these, depending on your part: A tool for the small screws on the rear derailleur. Helpful: none.

<sub>3D: focus upper_pulley, largest_sprocket, l_screw · show rear_derailleur, derailleur_hanger, cassette, chain, chainring · view derailleur_from_behind</sub>

Animation: "Push the derailleur in by hand" (clip limit-push-past)

**Does it go further in?**

- [ ] **Yes, past the largest sprocket** <sub>`too-far-in`</sub> → **BLOCK** (Next means it is fixed now): Do not ride like this: the chain can fall into the spokes. With the screwdriver or hex key, turn the screw marked L clockwise a quarter turn, then push and look again.
  - Show solution: "Turn the L screw clockwise a quarter turn" (l_screw rotate, clockwise, a quarter turn)
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`, `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/check-low-limit-by-hand@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 7. Check the gap to the sprockets · `check-b-gap` · check <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>check · 3 min</sub>

Keep the chain on the largest sprocket. Look from the side: the gap between the upper toothed wheel of the derailleur and the sprocket should be small, and the teeth should not touch.

> _When drive.rear_derailleur_model is known:_ The manual for {drive.rear_derailleur_model} gives the exact gap.

> **Why:** The B screw sets how far the derailleur sits from the sprockets. Too small a gap and the wheel touches the teeth and makes noise, too big a gap and the chain is slow to climb to the bigger sprockets. The wheel comes closest to the teeth on the largest sprocket, so the gap is checked there.
>
> **How:** Look from the side, between the upper toothed wheel and the tips of the sprocket teeth. Turning the B screw clockwise moves the wheel away from the sprocket, counterclockwise towards it.

Tools. Needed: none. One of these, depending on your part: A tool for the small screws on the rear derailleur. Helpful: none.

<sub>3D: focus upper_pulley, largest_sprocket, b_screw · show rear_derailleur, derailleur_hanger, cassette, chain · view derailleur_side_close</sub>

**Wrong gap?**

- [ ] **The wheel touches the sprocket, or almost** <sub>`touching`</sub> → With the screwdriver or hex key, turn the B screw at the back of the derailleur clockwise, a little at a time, until there is a small gap.
  - Show solution: "Turn the B screw clockwise a little" (b_screw rotate, clockwise, a little)
- [ ] **A big gap, and shifting here was slow** <sub>`wide-gap`</sub> → With the screwdriver or hex key, turn the B screw counterclockwise, a little at a time, until the gap is small but the teeth do not touch.
  - Show solution: "Turn the B screw counterclockwise a little" (b_screw rotate, counterclockwise, a little)
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`, `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/check-b-gap@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 8. Set the cable tension · `check-cable-tension` · check · only when drive.barrel_adjuster is derailleur or shifter or inline <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

<sub>check · 5 min</sub>

Turn the pedals by hand and shift one gear at a time, through all gears and back. Watch the chain: every shift should be quick and quiet.

<sub>Only when drive.barrel_adjuster is derailleur or shifter or inline; if unknown: ask.</sub>

> **Why:** The shifter pulls the derailleur with the cable, so the cable tension decides how well the chain follows each click. Cables stretch and settle with use, which is a common reason shifting gets slow over time.
>
> **How:** The barrel adjuster is the small ring on the gear cable that turns by hand. Seen from the side where the cable goes in, counterclockwise adds cable tension and clockwise lessens it. Change only a quarter turn at a time, then shift through all gears again.

<sub>3D: focus chain · show drivetrain · view drive_side</sub>

Animation: "Shift through every gear and back" (clip shift-through-gears)

**Slow or noisy?**

- [ ] **Slow or noisy shifting to easier gears** <sub>`slow-easier`</sub> → The cable is too loose. Look at the barrel adjuster from the side where the cable goes in, turn it counterclockwise a quarter turn, then shift again. Never turn it all the way out.
  - Show solution: "Turn the barrel adjuster counterclockwise a quarter turn" (barrel_adjuster rotate, counterclockwise, a quarter turn)
- [ ] **Slow or noisy shifting to harder gears** <sub>`slow-harder`</sub> → The cable is too tight. Look at the barrel adjuster from the side where the cable goes in, turn it clockwise a quarter turn, then shift again. If four turns do not help, a shop can check the cable.
  - Show solution: "Turn the barrel adjuster clockwise a quarter turn" (barrel_adjuster rotate, clockwise, a quarter turn)
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/check-cable-tension@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

### 9. procedure `release-bike` <sub>apart: bike_in_stand / bike_hung / bike_upside_down</sub>

- when choice.hold_bike is stand: Take the bike out of the stand · `unclamp-from-stand` (−bike_in_stand)
- when choice.hold_bike is hang: Take the bike down · `take-bike-down` (−bike_hung)
- when choice.hold_bike is upside_down: Turn the bike back over · `turn-bike-upright` (−bike_upside_down)

#### Take the bike out of the stand · `unclamp-from-stand`

<sub>action · 1 min</sub>

Hold the bike, open the stand clamp and put the bike on its wheels. With a heavy bike, ask someone to help.

> **Why:** The test ride needs the bike on its wheels. Holding it while the clamp opens stops it from dropping.
>
> **How:** Hold the frame or the saddle with one hand and open the clamp with the other. When the clamp lets go, the full weight of the bike comes onto your hand, so be ready for it.

Tools. Needed: Bike work stand. Helpful: none.

<sub>3D: focus stand_clamp · view whole_bike</sub>

Animation: "Open the clamp while you hold the bike" (stand_clamp rotate, counterclockwise, until open)

<sub>State: clears bike_in_stand</sub>

<sub>Reached by: `road-bike-stand/chain-falls-off-on-test-ride`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/unclamp-from-stand@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

#### Take the bike down · `take-bike-down`

<sub>action · 1 min</sub>

Hold the bike, lift it off the hook or rope and put the rear wheel on the ground.

> **Why:** The test ride needs the bike on its wheels. Lifting it off the hook first stops it from swinging or dropping.
>
> **How:** Hold the frame and the saddle and lift the bike a little, so its weight is off the hook or rope. Then lift the hook or rope clear and lower the rear wheel to the ground.

Tools. Needed: Strong hook or rope that can carry the bike. Helpful: none.

<sub>3D: focus saddle, rear_wheel · view whole_bike</sub>

Animation: "Lift the bike off and set it down" (bike push, down, until the rear wheel is on the ground)

<sub>State: clears bike_hung</sub>

<sub>Reached by: no profile journey</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/take-bike-down@city-derailleur-no-stand/hang) · test bike `city-derailleur-no-stand/hang`</sub>

#### Turn the bike back over · `turn-bike-upright`

<sub>action · 1 min</sub>

Turn the bike back onto its wheels. With a heavy bike, ask someone to help.

> **Why:** The test ride that checks the gears needs the bike on its wheels.
>
> **How:** Turn the bike slowly, and let both wheels touch the ground before you let go of the frame.

<sub>3D: focus bike · view whole_bike</sub>

Animation: "Turn the bike back onto its wheels" (bike rotate, half a turn)

<sub>State: clears bike_upside_down</sub>

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/turn-bike-upright@city-derailleur-no-stand/upside_down) · test bike `city-derailleur-no-stand/upside_down`</sub>

**Finish** (good path only; skipped after an exit):

### 10. Test ride the gears · `test-ride-gears` · safety check <sub>apart: nothing</sub>

<sub>safety check · 3 min</sub>

Ride slowly on a quiet, flat path and shift one gear at a time, from the hardest to the easiest gear and back. Every gear should change quickly and run quietly, and the chain should stay on the sprockets.

> _When drive.rear_speeds is known:_ Your bike has {drive.rear_speeds} gears at the rear.

> **Why:** Gears can look right while the bike stands and still misbehave under the force of pedalling. A chain that jumps can make you fall, so this ride is the last word on the adjustment.
>
> **How:** Ease off the pedals for a moment as you shift, so the chain moves smoothly. Listen for a rattle or clicking, and notice any gear that is slow to take hold. If you are unsure, repeat the gear that worried you.

<sub>3D: focus chain · show bike · view drive_side</sub>

Animation: "Shift one gear at a time while you ride" (clip shift-test-ride)

<sub>State: never while bike_in_stand · never while bike_hung · never while bike_upside_down</sub>

**Something wrong?**

- [ ] **It shifts slowly or rattles in some gears** <sub>`rattles`</sub> → **EXIT, shop only**: Your gears still do not shift cleanly. You can ride carefully, but take the bike to a shop soon. Most often the gear cable is the cause: the inner cable can be dirty, rusty or frayed, and its outer cover can be worn or kinked. The derailleur, or the hanger that holds it, can also be bent so little that you cannot see it. Other parts can cause this too. A shop can find the cause.
- [ ] **The chain jumps or falls off** <sub>`chain-off`</sub> → **EXIT, unsafe**: Stop riding: a chain that jumps can make you fall, and a chain that falls inwards can catch in the spokes and lock the wheel. Push the bike to a shop. Often the derailleur, or the hanger that holds it, is bent so little that you cannot see it. A worn chain or worn sprockets can also make the chain jump.
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `city-derailleur-no-stand/slow-shifting-upside-down`, `road-bike-stand/chain-falls-off-on-test-ride`, `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/test-ride-gears@city-derailleur-no-stand/stand) · test bike `city-derailleur-no-stand/stand`</sub>

## Case `test-rides` (ground)

Time of the complete path: 29 min (ground)

### 1. Park the bike · `park-bike` · action <sub>apart: nothing</sub>

<sub>action · 1 min</sub>

Put the bike on its kickstand, or lean it against a wall at the rear wheel, with the gears facing you. Never lean it on the handlebar: it can turn, and the bike falls.

> **Why:** While you look at the derailleur and turn a screw, the bike must stand steady. A bike that falls over can bend the derailleur, which sticks out on the side of the rear wheel.
>
> **How:** Press gently on the bike to check that it will not slip away before you let go. The gears are on the right-hand side of the bike, the side with the chain.

<sub>3D: focus kickstand, rear_wheel · view whole_bike</sub>

Animation: "Lean the rear wheel against the wall" (clip park-at-wall)

<sub>State: never while bike_in_stand · never while bike_hung · never while bike_upside_down</sub>

<sub>Reached by: `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/park-bike@city-derailleur-no-stand/ground) · test bike `city-derailleur-no-stand/ground`</sub>

### 2. Ride into the hardest gear · `ride-to-smallest-sprocket` · action <sub>apart: nothing</sub>

<sub>action · 2 min</sub>

Ride slowly on a quiet path and shift into the hardest gear, the smallest sprocket. Listen to the chain, then stop and park the bike as before.

> **Why:** On its wheels the bike can only shift while you ride. The limit screw is set with the chain at the end of its range, so you need to get the chain there first.
>
> **How:** Pedal lightly and shift one gear at a time, and wait for the chain to settle after each shift. When the shifter will not go further, the chain is on the smallest sprocket.

<sub>3D: focus shifter_rear, smallest_sprocket · show bike · view drive_side</sub>

<sub>State: never while bike_in_stand · never while bike_hung · never while bike_upside_down</sub>

<sub>Reached by: `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/ride-to-smallest-sprocket@city-derailleur-no-stand/ground) · test bike `city-derailleur-no-stand/ground`</sub>

### 3. Set the outer limit (H screw) · `check-high-limit` · check <sub>apart: nothing</sub>

<sub>Card text: in case `wheel-free` above.</sub>

### 4. Ride into the easiest gear · `ride-to-largest-sprocket` · action <sub>apart: nothing</sub>

<sub>action · 2 min</sub>

Ride slowly and shift one gear at a time into the easiest gear, the largest sprocket, then stop and park the bike as before. If the chain moves past it towards the spokes, stop pedalling at once.

> **Why:** The inner limit decides whether the chain can fall towards the spokes, so this end of the range needs the most care. Shifting one gear at a time gives the chain time to settle.
>
> **How:** The largest sprocket is the one nearest the spokes. Pedal lightly, and when the shifter will not go further, the chain is on it.

<sub>3D: focus shifter_rear, largest_sprocket · show bike · view drive_side</sub>

<sub>State: never while bike_in_stand · never while bike_hung · never while bike_upside_down</sub>

<sub>Reached by: `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/ride-to-largest-sprocket@city-derailleur-no-stand/ground) · test bike `city-derailleur-no-stand/ground`</sub>

### 5. Set the inner limit (L screw) · `check-low-limit` · check <sub>apart: nothing</sub>

<sub>Card text: in case `wheel-free` above.</sub>

### 6. Double-check the inner limit · `check-low-limit-by-hand` · safety check <sub>apart: nothing</sub>

<sub>Card text: in case `wheel-free` above.</sub>

- buttons: `too-far-in` (BLOCK)

### 7. Check the gap to the sprockets · `check-b-gap` · check <sub>apart: nothing</sub>

<sub>Card text: in case `wheel-free` above.</sub>

### 8. Set the cable tension on short rides · `check-cable-tension-riding` · check · only when drive.barrel_adjuster is derailleur or shifter or inline <sub>apart: nothing</sub>

<sub>check · 10 min</sub>

Ride slowly and shift one gear at a time, through all gears and back: every shift should be quick and quiet. Stop and park the bike before you turn anything.

<sub>Only when drive.barrel_adjuster is derailleur or shifter or inline; if unknown: ask.</sub>

> **Why:** The shifter pulls the derailleur with the cable, so the cable tension decides how well the chain follows each click. Cables stretch and settle with use, which is a common reason shifting gets slow over time.
>
> **How:** The barrel adjuster is the small ring on the gear cable that turns by hand. Seen from the side where the cable goes in, counterclockwise adds cable tension and clockwise lessens it. Change only a quarter turn at a time, so the next ride shows the effect.

<sub>3D: focus chain · show drivetrain · view drive_side</sub>

<sub>State: never while bike_in_stand · never while bike_hung · never while bike_upside_down</sub>

**Slow or noisy?**

- [ ] **Slow or noisy shifting to easier gears** <sub>`slow-easier`</sub> → The cable is too loose. Park the bike. Look at the barrel adjuster from the side where the cable goes in, turn it counterclockwise a quarter turn, then ride and shift again. Never turn it all the way out.
  - Show solution: "Turn the barrel adjuster counterclockwise a quarter turn" (barrel_adjuster rotate, counterclockwise, a quarter turn)
- [ ] **Slow or noisy shifting to harder gears** <sub>`slow-harder`</sub> → The cable is too tight. Park the bike. Look at the barrel adjuster from the side where the cable goes in, turn it clockwise a quarter turn, then ride and shift again. If four turns do not help, a shop can check the cable.
  - Show solution: "Turn the barrel adjuster clockwise a quarter turn" (barrel_adjuster rotate, clockwise, a quarter turn)
- [ ] **Next** (no answer) → the goal in the text is met

<sub>Reached by: `unknown-bike/test-rides`</sub>

<sub>[Open in the app](http://localhost:5173/?dev#card=adjust-rear-shifting/check-cable-tension-riding@city-derailleur-no-stand/ground) · test bike `city-derailleur-no-stand/ground`</sub>

**Finish** (good path only; skipped after an exit):

### 9. Test ride the gears · `test-ride-gears` · safety check <sub>apart: nothing</sub>

<sub>Card text: in case `wheel-free` above.</sub>

- buttons: `rattles` (EXIT shop_only) · `chain-off` (EXIT unsafe)

## Exits before the first step

- drive.gear_type = derailleur, drive.shifting = electronic → **EXIT, not covered**
- drive.gear_type = derailleur, drive.shifting = unknown → **EXIT, not covered**
- drive.gear_type = hub_gear → **EXIT, not covered**
- drive.gear_type = gearbox → **EXIT, not covered**
- drive.gear_type = single_speed → **EXIT, not covered**
- drive.gear_type = unknown → **EXIT, not covered**

## Test bikes

The variants of this flow (dev server bundle; card links and the review grid use them). Each walks with default taps: the first good answer on a card that needs one.

- `city-derailleur-no-stand/stand`: tutorial complete
- `city-derailleur-no-stand/hang`: tutorial complete
- `city-derailleur-no-stand/upside_down`: tutorial complete
- `city-derailleur-no-stand/ground`: tutorial complete
- `road-bike-stand/stand`: tutorial complete
- `road-bike-stand/hang`: tutorial complete
- `road-bike-stand/upside_down`: tutorial complete
- `road-bike-stand/ground`: tutorial complete
- `unknown-bike/stand`: tutorial complete
- `unknown-bike/hang`: tutorial complete
- `unknown-bike/upside_down`: tutorial complete
- `unknown-bike/ground`: tutorial complete
- `e-trekking-hub-gear/stand`: shows no card (not covered)
- `e-trekking-hub-gear/hang`: shows no card (not covered)
- `e-trekking-hub-gear/upside_down`: shows no card (not covered)
- `e-trekking-hub-gear/ground`: shows no card (not covered)
