# Sheet

> Test build. The repair steps are unverified drafts and were not checked by a mechanic.

What the user reads outside the flows: the bike sheet, job and shop texts, state labels, tools. Everything read inside a flow is in its file in [flows/](flows/).
A mechanic reviews the mechanics and approves; an agent reads the wording as a beginner would, which never counts as approval.

## Bike sheet

### Bike sheet: Bike / Fahrrad

<sub>Unit `sheet:fact-group:bike` · hash `86bf94b9daff` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>The bike sheet's group "Bike / Fahrrad", icon `bike`. One line per fact: its label, then what the user can enter.</sub>

- **Type / Typ** <sub>`bike.category`, enum, asked when needed</sub>
  - Question: "What type of bike is it? / Was für ein Fahrradtyp ist es?" Help behind "?": A mountain bike has wide, knobbly tyres and a straight handlebar. A road or gravel bike has narrow tyres and often a curved handlebar. A trekking or city bike is made for everyday rides, often with mudguards, lights and a rack. A cargo bike carries loads in a box or on a long rack. / Ein Mountainbike hat breite, grobstollige Reifen und einen geraden Lenker. Ein Rennrad oder Gravelbike hat schmale Reifen und oft einen gebogenen Lenker. Ein Trekking- oder Stadtrad ist für den Alltag gemacht, oft mit Schutzblechen, Licht und Gepäckträger. Ein Lastenrad trägt Lasten in einer Kiste oder auf einem langen Gepäckträger.
  - `mtb`: Mountain bike / Mountainbike
  - `road_gravel`: Road or gravel bike / Rennrad oder Gravelbike
  - `trekking_city`: Trekking or city bike / Trekking- oder Stadtrad
  - `cargo`: Cargo bike / Lastenrad
- **E-bike / E-Bike** <sub>`bike.ebike`, boolean, asked when needed</sub>
  - Question: "Is your bike an e-bike? / Ist dein Fahrrad ein E-Bike?" Help behind "?": An e-bike has a battery, usually on the frame or behind the seat post, and a motor at the pedals or in a wheel hub. / Ein E-Bike hat einen Akku, meist am Rahmen oder hinter der Sattelstütze, und einen Motor an den Pedalen oder in einer Radnabe.
  - `true`: Yes, it has a motor / Ja, es hat einen Motor
  - `false`: No motor / Kein Motor
- **Brand / Marke** <sub>`bike.brand`, text, never asked</sub>
- **Model / Modell** <sub>`bike.model`, text, never asked</sub>
- **Series / Serie** <sub>`bike.line`, text, never asked</sub>
- **Model year / Modelljahr** <sub>`bike.year`, number, 1970 to 2030, never asked</sub>
- **Handlebar / Lenker** <sub>`bike.handlebar`, enum, never asked</sub>
  - `drop`: Drop bar, curved down / Rennlenker, nach unten gebogen
  - `flat`: Flat bar / Gerader Lenker
  - `riser`: Riser bar, bent up at the ends / Riser-Lenker, an den Enden nach oben gebogen
- **Frame colour / Rahmenfarbe** <sub>`bike.colour`, text, never asked</sub>

### Bike sheet: Drivetrain / Antrieb

<sub>Unit `sheet:fact-group:drive` · hash `54c2145882ca` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>The bike sheet's group "Drivetrain / Antrieb", icon `drivetrain`. One line per fact: its label, then what the user can enter.</sub>

- **Gears / Schaltung** <sub>`drive.gear_type`, enum, asked when needed (its question is in the flows that ask it)</sub>
- **Shifting / Schaltart** <sub>`drive.shifting`, enum, asked when needed (its question is in the flows that ask it)</sub>
- **Derailleur screw heads / Schraubenköpfe am Schaltwerk** <sub>`drive.rear_derailleur_screws`, enum, never asked, from the bike's data</sub>
  - `cross`: Cross-head screws / Kreuzschlitzschrauben
  - `hex`: Hex screws / Innensechskantschrauben
- **Barrel adjuster / Zugeinsteller** <sub>`drive.barrel_adjuster`, enum, asked when needed (its question is in the flows that ask it)</sub>
- **Rear speeds / Gänge hinten** <sub>`drive.rear_speeds`, number, 1 to 13, never asked</sub>
- **Rear derailleur / Schaltwerk** <sub>`drive.rear_derailleur_model`, text, never asked</sub>
- **Shifter / Schalthebel** <sub>`drive.shifter_model`, text, never asked</sub>
- **Sprockets / Kassette** <sub>`drive.cassette_model`, text, never asked</sub>
- **Chain / Kette** <sub>`drive.chain_model`, text, never asked</sub>
- **Crankset / Kurbel** <sub>`drive.crankset_model`, text, never asked</sub>

### Bike sheet: Geometry / Geometrie

<sub>Unit `sheet:fact-group:geometry` · hash `a6a307fe530a` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>The bike sheet's group "Geometry / Geometrie", icon `geometry`. One line per fact: its label, then what the user can enter.</sub>

- **Stack / Stack** <sub>`geometry.stack_mm`, number in mm, 450 to 720, never asked</sub>
- **Reach / Reach** <sub>`geometry.reach_mm`, number in mm, 330 to 520, never asked</sub>
- **Head tube / Steuerrohr** <sub>`geometry.head_tube_mm`, number in mm, 80 to 260, never asked</sub>
- **Seat tube / Sitzrohr** <sub>`geometry.seat_tube_mm`, number in mm, 330 to 640, never asked</sub>
- **Top tube (effective) / Oberrohr (effektiv)** <sub>`geometry.top_tube_mm`, number in mm, 480 to 700, never asked</sub>
- **Chainstay / Kettenstrebe** <sub>`geometry.chainstay_mm`, number in mm, 390 to 520, never asked</sub>
- **Wheelbase / Radstand** <sub>`geometry.wheelbase_mm`, number in mm, 900 to 1400, never asked</sub>
- **BB drop / Tretlagerabsenkung** <sub>`geometry.bb_drop_mm`, number in mm, 0 to 90, never asked</sub>
- **Head angle / Lenkwinkel** <sub>`geometry.head_angle_deg`, number in deg, 62 to 76, never asked</sub>
- **Seat angle / Sitzwinkel** <sub>`geometry.seat_angle_deg`, number in deg, 68 to 79, never asked</sub>
- **Wheel size / Laufradgröße** <sub>`geometry.wheel_bsd_mm`, number in mm, never asked</sub>
  - `559`: 26 inch (559 mm) / 26 Zoll (559 mm)
  - `584`: 27.5 inch, 650B (584 mm) / 27,5 Zoll, 650B (584 mm)
  - `622`: 28 or 29 inch, 700C (622 mm) / 28 oder 29 Zoll, 700C (622 mm)

## Jobs and shop texts

### Adjust the rear gears

<sub>Unit `sheet:job:adjust-rear-shifting` · hash `8f20f9c2eb03` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Shop text: "The rear gears shift slowly or noisily. Please adjust the rear derailleur and check the gear cable."

Price: <range> (<source, date>)

Service: every 1500 km (<source, date>)

Tutorial: `adjust-rear-shifting`

### Clean and oil the chain

<sub>Unit `sheet:job:chain-care` · hash `df6d8765457e` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Shop text: "The chain is dry, dirty or rusty. Please clean and oil it, and check it for wear."

Price: <range> (<source, date>)

Service: every 300 km (<source, date>)

Tutorial: none (shop only)

### Have the rear gears checked

<sub>Unit `sheet:job:derailleur-check-at-shop` · hash `82b753e49088` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Shop text: "The rear gears do not work as they should. Please check the rear derailleur, the part that holds it, and the gear cable."

Price: <range> (<source, date>)

Tutorial: none (shop only)

## State labels

### State: bike_in_stand

<sub>Unit `sheet:state:bike_in_stand` · hash `a87311ed8f9d` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

The bike is clamped in a work stand.

Put back: "Take the bike out of the stand."

### State: bike_hung

<sub>Unit `sheet:state:bike_hung` · hash `1a0436a1b739` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

The bike hangs from a hook or a rope.

Put back: "Take the bike down."

### State: bike_upside_down

<sub>Unit `sheet:state:bike_upside_down` · hash `aec4728757ec` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

The bike stands upside down on its saddle and handlebar.

Put back: "Turn the bike back onto its wheels."

## Tools

### Bike work stand

<sub>Unit `sheet:tool:bike-stand` · hash `77a55a73cbcf` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Name: "Bike work stand" (tool)
<sub>Step texts may call it: "stand"</sub>

### Strong hook or rope that can carry the bike

<sub>Unit `sheet:tool:hook-or-rope` · hash `b3f0606029b5` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Name: "Strong hook or rope that can carry the bike" (tool)
<sub>Step texts may call it: "hook or rope"</sub>

### Soft mat or old blanket

<sub>Unit `sheet:tool:work-mat` · hash `31eb57c9c5b3` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Name: "Soft mat or old blanket" (tool)
<sub>Step texts may call it: "mat", "blanket"</sub>
- Instead you can use: Flattened cardboard box

### Small cross-head screwdriver

<sub>Unit `sheet:tool:small-cross-screwdriver` · hash `9c6cedcfa56d` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Name: "Small cross-head screwdriver" (tool)
<sub>Step texts may call it: "screwdriver"</sub>
- Instead you can use: Bike multi-tool with a small cross-head bit

### Small hex keys

<sub>Unit `sheet:tool:small-hex-keys` · hash `29b1356bf29a` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Name: "Small hex keys" (tool)
<sub>Step texts may call it: "hex key"</sub>
- Instead you can use: Bike multi-tool with small hex keys

## Tool sets (one of these)

### A tool for the small screws on the rear derailleur

<sub>Unit `sheet:tool-set:derailleur-screw-tool` · hash `5513ce84a7c2` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

Name: "A tool for the small screws on the rear derailleur" (one of these, depending on your part)

How to tell: "Look at the small screws on the back of the rear derailleur. A cross in the screw head needs the screwdriver. A six-sided hole needs a hex key."

- Small cross-head screwdriver <sub>shown alone when drive.rear_derailleur_screws is cross</sub>
- Small hex keys <sub>shown alone when drive.rear_derailleur_screws is hex</sub>
