# Sheet

> Test build. The repair steps are unverified drafts and were not checked by a mechanic.

What the user reads outside the flows: the bike sheet, job and shop texts, state labels, 3D part names, tools. Everything read inside a flow is in its file in [flows/](flows/).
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

<sub>Unit `sheet:state:bike_in_stand` · hash `8738bdf466f8` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

The bike is clamped in a work stand.

Put back: "Take the bike out of the stand."

3D: held in a work stand

### State: bike_hung

<sub>Unit `sheet:state:bike_hung` · hash `96328b86efce` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

The bike hangs from a hook or a rope.

Put back: "Take the bike down."

3D: hung up

### State: bike_upside_down

<sub>Unit `sheet:state:bike_upside_down` · hash `5500201c9174` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

The bike stands upside down on its saddle and handlebar.

Put back: "Turn the bike back onto its wheels."

3D: turned upside down

## 3D part names

### The whole bike

<sub>Unit `sheet:node:bike` · hash `1132ac56962c` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Bike" / "Fahrrad"
- Name: "The whole bike" / "Das ganze Fahrrad"
- Other names: "Drag to turn it, pinch to zoom." / "Ziehen zum Drehen, zwei Finger zum Zoomen."
- What it does: "Tap any part to see its name." / "Tippe auf ein Teil, um seinen Namen zu sehen."

### Frame

<sub>Unit `sheet:node:frame` · hash `2767e6e98ba6` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Frame" / "Rahmen"
- Name: "Frame" / "Rahmen"
- Other names: "Main frame and rear triangle" / "Hauptrahmen und Hinterbau"
- What it does: "Everything else is fixed to it." / "Alles andere ist daran befestigt."

### Fork

<sub>Unit `sheet:node:fork` · hash `475e949028b5` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Fork" / "Gabel"
- Name: "Fork" / "Gabel"
- Other names: "Holds the front wheel" / "Hält das Vorderrad"
- What it does: "Steers the bike. On mountain bikes it also absorbs bumps." / "Lenkt das Fahrrad. Beim Mountainbike federt sie auch Stöße ab."

### Front wheel

<sub>Unit `sheet:node:front_wheel` · hash `42788d38b364` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Front wheel" / "Vorderrad"
- Name: "Front wheel" / "Vorderrad"
- Other names: "Rim, tyre and spokes" / "Felge, Reifen und Speichen"
- What it does: "Turns with the handlebar." / "Dreht sich mit dem Lenker."

### Rear wheel

<sub>Unit `sheet:node:rear_wheel` · hash `7d45b69c619f` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Rear wheel" / "Hinterrad"
- Name: "Rear wheel" / "Hinterrad"
- Other names: "Rim, tyre and spokes" / "Felge, Reifen und Speichen"
- What it does: "Carries the sprockets on its hub and drives the bike." / "Trägt die Ritzel auf der Nabe und treibt das Fahrrad an."

### Saddle

<sub>Unit `sheet:node:saddle` · hash `94cdc402345f` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Saddle" / "Sattel"
- Name: "Saddle" / "Sattel"
- Other names: "Also called the seat" / "Auch Sitz genannt"
- What it does: "Where you sit." / "Hier sitzt du."

### Seat post

<sub>Unit `sheet:node:seat_post` · hash `e0c4e2864cd0` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Seat post" / "Sattelstütze"
- Name: "Seat post" / "Sattelstütze"
- Other names: "The tube that holds the saddle" / "Das Rohr, das den Sattel hält"
- What it does: "Sets the saddle height." / "Stellt die Sattelhöhe ein."

### Handlebar and stem

<sub>Unit `sheet:node:handlebar` · hash `843277bcb126` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Handlebar" / "Lenker"
- Name: "Handlebar and stem" / "Lenker und Vorbau"
- Other names: "Cockpit" / "Cockpit"
- What it does: "Holds the shifters and brake levers." / "Hält die Schalthebel und die Bremshebel."

### Brake levers

<sub>Unit `sheet:node:brake_lever` · hash `6d0da7d34de5` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Brake lever" / "Bremshebel"
- Name: "Brake levers" / "Bremshebel"
- Other names: "One on each side of the handlebar" / "Einer auf jeder Seite des Lenkers"
- What it does: "Pull them to brake." / "Zieh daran, um zu bremsen."

### Kickstand

<sub>Unit `sheet:node:kickstand` · hash `a453e485344f` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Kickstand" / "Ständer"
- Name: "Kickstand" / "Ständer"
- Other names: "Also called the side stand" / "Auch Seitenständer genannt"
- What it does: "Holds the bike upright when parked." / "Hält das Fahrrad im Stand aufrecht."

### Work stand clamp

<sub>Unit `sheet:node:stand_clamp` · hash `16a17a54114c` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Clamp" / "Klemme"
- Name: "Work stand clamp" / "Klemme des Montageständers"
- Other names: "Part of the work stand" / "Teil des Montageständers"
- What it does: "Holds the bike by the seat post." / "Hält das Fahrrad an der Sattelstütze."

### Motor and battery

<sub>Unit `sheet:node:motor` · hash `87bcbe6fe363` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Motor" / "Motor"
- Name: "Motor and battery" / "Motor und Akku"
- Other names: "E-bike drive" / "E-Bike-Antrieb"
- What it does: "Helps you pedal. Work on it belongs in a shop." / "Unterstützt dich beim Treten. Arbeiten daran gehören in die Werkstatt."

### Chainring

<sub>Unit `sheet:node:chainring` · hash `25884a66775d` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Chainring" / "Kettenblatt"
- Name: "Chainring" / "Kettenblatt"
- Other names: "The front gear" / "Das vordere Zahnrad"
- What it does: "Where your pedalling force enters the chain." / "Hier gelangt deine Tretkraft auf die Kette."

### Crank and pedal

<sub>Unit `sheet:node:crank` · hash `553839e22705` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Crank" / "Kurbel"
- Name: "Crank and pedal" / "Kurbel und Pedal"
- Other names: "Crank arm" / "Kurbelarm"
- What it does: "Turns the chainring when you pedal." / "Dreht das Kettenblatt, wenn du trittst."

### Chain

<sub>Unit `sheet:node:chain` · hash `d8e9c7dff87e` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Chain" / "Kette"
- Name: "Chain" / "Kette"
- Other names: "Part of the drivetrain" / "Teil des Antriebs"
- What it does: "Runs around the chainring, a sprocket and the derailleur." / "Läuft um das Kettenblatt, ein Ritzel und das Schaltwerk."

### Sprockets

<sub>Unit `sheet:node:cassette` · hash `68a82590cfea` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Sprockets" / "Ritzel"
- Name: "Sprockets" / "Ritzel"
- Other names: "Also called the cassette, cogs or rear gears" / "Auch Kassette oder Zahnkranz genannt"
- What it does: "The stack of rear gears the chain moves across." / "Das Paket hinterer Zahnräder, über die die Kette wandert."

### Smallest sprocket

<sub>Unit `sheet:node:smallest_sprocket` · hash `ae076cbfb1ca` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Smallest sprocket" / "Kleinstes Ritzel"
- Name: "Smallest sprocket" / "Kleinstes Ritzel"
- Other names: "The hardest gear" / "Der schwerste Gang"
- What it does: "The outermost sprocket, furthest from the spokes." / "Das äußerste Ritzel, am weitesten von den Speichen entfernt."

### Largest sprocket

<sub>Unit `sheet:node:largest_sprocket` · hash `d8453b33f7a0` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Largest sprocket" / "Größtes Ritzel"
- Name: "Largest sprocket" / "Größtes Ritzel"
- Other names: "The easiest gear" / "Der leichteste Gang"
- What it does: "The innermost sprocket, closest to the spokes." / "Das innerste Ritzel, am nächsten an den Speichen."

### Rear derailleur

<sub>Unit `sheet:node:rear_derailleur` · hash `d41e2a55e50b` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Derailleur" / "Schaltwerk"
- Name: "Rear derailleur" / "Hinteres Schaltwerk"
- Other names: "Also called the rear mech" / "Auch nur Schaltwerk genannt"
- What it does: "Moves the chain from sprocket to sprocket." / "Bringt die Kette von Ritzel zu Ritzel."

### Derailleur hanger

<sub>Unit `sheet:node:derailleur_hanger` · hash `8aa49b117935` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Hanger" / "Schaltauge"
- Name: "Derailleur hanger" / "Schaltauge"
- Other names: "Also called the dropout" / "Auch Ausfallende genannt"
- What it does: "The small plate that holds the derailleur on the frame." / "Die kleine Platte, die das Schaltwerk am Rahmen hält."

### Upper jockey wheel

<sub>Unit `sheet:node:upper_pulley` · hash `7d01ad676e70` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Upper wheel" / "Obere Rolle"
- Name: "Upper jockey wheel" / "Obere Leitrolle"
- Other names: "Also called the guide pulley" / "Auch Schaltröllchen genannt"
- What it does: "The upper of the two small toothed wheels on the derailleur." / "Das obere der beiden kleinen Zahnräder am Schaltwerk."

### Limit screw H

<sub>Unit `sheet:node:h_screw` · hash `f71d815b43f6` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "H" / "H"
- Name: "Limit screw H" / "Anschlagschraube H"
- Other names: "Marked H on the derailleur" / "Am Schaltwerk mit H markiert"
- What it does: "Sets how far out the derailleur can go." / "Legt fest, wie weit das Schaltwerk nach außen gehen kann."

### Limit screw L

<sub>Unit `sheet:node:l_screw` · hash `faf2a6c76c43` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "L" / "L"
- Name: "Limit screw L" / "Anschlagschraube L"
- Other names: "Marked L on the derailleur" / "Am Schaltwerk mit L markiert"
- What it does: "Sets how far in, towards the spokes, the derailleur can go." / "Legt fest, wie weit das Schaltwerk nach innen, zu den Speichen hin, gehen kann."

### Cable clamp bolt

<sub>Unit `sheet:node:cable_bolt` · hash `5b6952a2481e` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Cable bolt" / "Klemmschraube"
- Name: "Cable clamp bolt" / "Klemmschraube für den Zug"
- Other names: "Also called the cable anchor bolt" / "Auch Zugklemmschraube genannt"
- What it does: "Clamps the gear cable to the derailleur." / "Klemmt den Schaltzug am Schaltwerk fest."

### B screw

<sub>Unit `sheet:node:b_screw` · hash `639edaf4a5c4` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "B screw" / "B-Schraube"
- Name: "B screw" / "B-Schraube"
- Other names: "Also called the B-tension screw" / "Auch B-Spannschraube genannt"
- What it does: "Sets the gap between the upper wheel and the sprockets." / "Legt den Abstand zwischen der oberen Rolle und den Ritzeln fest."

### Barrel adjuster

<sub>Unit `sheet:node:barrel_adjuster` · hash `352accc56b3e` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Barrel adjuster" / "Einstellschraube"
- Name: "Barrel adjuster" / "Einstellschraube"
- Other names: "Also called the cable adjuster" / "Auch Zugeinsteller genannt"
- What it does: "Changes the cable tension in small steps." / "Verändert die Zugspannung in kleinen Schritten."

### Barrel adjuster at the derailleur

<sub>Unit `sheet:node:rear_barrel` · hash `0f7f073cecad` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Barrel adjuster" / "Einstellschraube"
- Name: "Barrel adjuster at the derailleur" / "Einstellschraube am Schaltwerk"
- Other names: "Also called the cable adjuster" / "Auch Zugeinsteller genannt"
- What it does: "Changes the cable tension in small steps." / "Verändert die Zugspannung in kleinen Schritten."

### Barrel adjuster at the front

<sub>Unit `sheet:node:front_barrel` · hash `f8b1dfff660e` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Barrel adjuster" / "Einstellschraube"
- Name: "Barrel adjuster at the front" / "Einstellschraube vorn"
- Other names: "On the shifter, or in the cable near the handlebar" / "Am Schalthebel oder im Zug nahe am Lenker"
- What it does: "Changes the cable tension in small steps." / "Verändert die Zugspannung in kleinen Schritten."

### Gear cable

<sub>Unit `sheet:node:shift_cable` · hash `8ab9aac25b1d` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Cable" / "Zug"
- Name: "Gear cable" / "Schaltzug"
- Other names: "Inner wire in its housing" / "Innenzug in seiner Hülle"
- What it does: "Carries the pull from the shifter to the derailleur." / "Überträgt den Zug vom Schalthebel zum Schaltwerk."

### Drivetrain

<sub>Unit `sheet:node:drivetrain` · hash `539dff8fe806` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Drivetrain" / "Antrieb"
- Name: "Drivetrain" / "Antrieb"
- Other names: "Chainring, chain, sprockets and derailleur" / "Kettenblatt, Kette, Ritzel und Schaltwerk"
- What it does: "Everything that turns pedalling into driving the rear wheel." / "Alles, was dein Treten in den Antrieb des Hinterrads verwandelt."

### Rear end of the frame

<sub>Unit `sheet:node:rear_end` · hash `85155fc12471` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Rear end" / "Hinterbau"
- Name: "Rear end of the frame" / "Hinterbau des Rahmens"
- Other names: "Stay ends, dropouts and rear hub" / "Strebenenden, Ausfallenden und Hinterradnabe"
- What it does: "Where the rear wheel and the derailleur hanger are held." / "Hier werden das Hinterrad und das Schaltauge gehalten."

### Right shifter

<sub>Unit `sheet:node:shifter_rear` · hash `a1bbc47f5b94` · mechanic: ⬜ not reviewed · agent: ⬜ not reviewed</sub>

<sub>Shown when the part is tapped in the 3D view (the tag is the label); it describes the part, never a repair.</sub>

- Tag on the part: "Shifter" / "Schalthebel"
- Name: "Right shifter" / "Rechter Schalthebel"
- Other names: "Also called the shift lever" / "Auch Schaltgriff genannt"
- What it does: "Pulls or releases the gear cable." / "Zieht oder löst den Schaltzug."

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
