// Developer page (player/stage-dev.html, not linked from the app): two bikes side by side, each a ThreeStage, both
// drawn by one shared StageRenderer (stage/renderer.ts). It proves that one renderer draws several views and is the
// place to look at a clip on two bikes at once: stage-dev.html?clip=b-gap-adjust. It sits beside main.ts, not in
// stage/, because it loads the content bundle for the part texts, as the app does (the 3D view never reads it).
// npm run test:e2e checks it (extras/two-views).

import { loadBundle } from '../../core/content.js';
import { loadLibrary } from './stage/library.js';
import { StageRenderer } from './stage/renderer.js';
import { ThreeStage } from './stage/three-stage.js';

const BIKES: Array<{ name: string; facts: Record<string, unknown> }> = [
  { name: 'Road, drop bar, 11', facts: { 'bike.category': 'road_gravel', 'bike.handlebar': 'drop', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 11 } },
  { name: 'MTB, riser bar, 12', facts: { 'bike.category': 'mtb', 'bike.handlebar': 'riser', 'drive.gear_type': 'derailleur', 'drive.rear_speeds': 12 } },
];

async function boot(): Promise<void> {
  const root = document.getElementById('root')!;
  await loadLibrary();
  const content = await loadBundle();
  const texts = content.nodeTexts();
  // the bike in the stand, as the state label bike_in_stand sets it (content/states.yaml)
  const scene = content.scene(['bike_in_stand']);
  const clip = new URLSearchParams(location.search).get('clip') ?? 'hanger-bend';
  const shared = new StageRenderer();
  const views = BIKES.map((b) => {
    const stage = new ThreeStage(shared, texts);
    const box = document.createElement('div');
    box.className = 'devview';
    box.append(stage.el);
    root.append(box);
    stage.show({
      id: `dev:${clip}`, bike: b.name, focus: ['rear_derailleur'], view: 'derailleur_side_close',
      animation: { clip, caption: `${b.name}: ${clip}` }, scene, facts: b.facts as any,
    });
    return stage;
  });
  (window as any).__views = views;
}

boot();
