// Developer page (player/stage-dev.html, not linked from the app): two bikes side by side, each a ThreeStage, both
// drawn by one shared StageRenderer (renderer.ts). It proves that one renderer draws several views (the review grid
// builds on this) and is the place to look at a clip on two bikes at once: stage-dev.html?clip=b-gap-adjust.
// npm run test:e2e checks it (extras/two-views).

import { loadLibrary } from './library.js';
import { StageRenderer } from './renderer.js';
import { ThreeStage } from './three-stage.js';

const BIKES: Array<{ name: string; facts: Record<string, unknown> }> = [
  { name: 'Road, drop bar, 11', facts: { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 } },
  { name: 'MTB, riser bar, 12', facts: { 'bike.category': 'mtb', 'bike.handlebar': 'riser', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 12 } },
];

async function boot(): Promise<void> {
  const root = document.getElementById('root')!;
  await loadLibrary();
  const clip = new URLSearchParams(location.search).get('clip') ?? 'hanger-bend';
  const shared = new StageRenderer();
  const views = BIKES.map((b) => {
    const stage = new ThreeStage(shared);
    const box = document.createElement('div');
    box.className = 'devview';
    box.append(stage.el);
    root.append(box);
    stage.show({
      id: `dev:${clip}`, bike: b.name, focus: ['rear_derailleur'], view: 'derailleur_side_close',
      animation: { clip, caption: `${b.name}: ${clip}` }, labels: ['bike_in_stand'], facts: b.facts as any,
    });
    return stage;
  });
  (window as any).__views = views;
}

boot();
