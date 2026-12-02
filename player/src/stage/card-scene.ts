// What a card asks the 3D view to show, worked out from its StageView: the names the stage does not know or has not built yet (planned), how the
// bike is held before and after the step, what is off the bike, which parts are marked and which are drawn, the
// named view, and where the derailleur rests. What a state label changes (pose, hidden nodes) comes from the scene table
// it is given (content/states.yaml, `StageContent.scenes`). Also a clip's Frame.scene added to the card's. Pure: no three.js
// objects are changed here; ThreeStage applies the result.

import type { LabelScene, StageView } from './types.js';
import type { Frame } from './anim.js';
import { BARREL_HOLDERS, pickedParts, type BarrelPick } from './barrel.js';
import type { BikeModel } from './bike.js';
import { CLIPS, MOTIONS, NODES, PLANNED, VIEWS } from '../../../catalog/3d.js';
import { HELD_PARTS, partsOf, showPartsOf, type Pose } from './registry.js';
import { addHeld, shownParts } from './visibility.js';

export interface CardScene {
  /** names the stage does not know ('node "x"', 'clip "y"' …); any of them: the whole bike, no highlight */
  problems: string[];
  /** names that are planned (`PLANNED`, catalog/3d.ts) and not built yet, written like `problems`; the same fallback, but expected: no warning, the view says "3D view not ready" */
  planned: string[];
  /** state labels without a scene (the bike is drawn as usual) */
  unknownLabels: string[];
  /** the card's focus nodes, without 'bike' (none on a fallback) */
  focus: string[];
  /** the marked parts */
  hot: Set<string>;
  /** the parts drawn plain on a card with `show`; null on a card without (then nothing is hidden by the card) */
  shown: Set<string> | null;
  /** parts off the bike both before and after the step */
  hidden: Set<string>;
  poseBefore: Pose;
  poseAfter: Pose;
  /** how the bike is held during the step */
  pose: Pose;
  /** the named view */
  viewName: string;
  /** the rest of the bike stays drawn around the focus (whole bike, or nothing marked) */
  ctxAll: boolean;
  /** which sprocket the derailleur rests on: a card on the smallest or largest sprocket, else undefined */
  restGear: 'smallest' | 'largest' | undefined;
}

/** The names content may use before they are built: the catalog's `PLANNED`, or a test's own. */
export type PlannedNames = { nodes: readonly string[]; views: readonly string[]; clips: readonly string[] };

/** A name the stage has not built: planned ahead (listed in `planned`) or unknown (`unknown`), written as 'node "x"'. */
export interface NameProblems {
  unknown: string[];
  planned: string[];
}

/**
 * What an animation names that the stage does not have ('clip "x"', 'view "y"' …), split into planned names and
 * unknown ones; both empty when it can be played. A planned name is never played either.
 */
export function animProblems(a: any, planned: PlannedNames = PLANNED): NameProblems {
  const out: NameProblems = { unknown: [], planned: [] };
  const miss = (kind: string, name: string, list: readonly string[], text = `${kind} "${name}"`) => (list.includes(name) ? out.planned : out.unknown).push(text);
  if (a?.clip && !(CLIPS as readonly string[]).includes(a.clip)) miss('clip', a.clip, planned.clips);
  if (a && !a.clip) {
    if (!NODES[a.target] && planned.nodes.includes(a.target)) out.planned.push(`node "${a.target}"`);
    else if (!NODES[a.target] || !(MOTIONS as readonly string[]).includes(a.motion)) out.unknown.push(`animation ${a.motion ?? '?'} on "${a.target ?? '?'}"`);
  }
  if (a?.view && !(VIEWS as readonly string[]).includes(a.view)) miss('view', a.view, planned.views);
  return out;
}

/** The pose and the hidden parts that a set of state labels gives. */
function sceneOf(labels: string[], scenes: Record<string, LabelScene>, unknown: string[]): { pose: Pose; hides: Set<string> } {
  let pose: Pose = 'ground';
  const hides = new Set<string>();
  for (const l of labels) {
    const sc = scenes[l];
    if (!sc) {
      unknown.push(l);
      continue;
    }
    if (sc.pose) pose = sc.pose;
    for (const n of sc.hides ?? []) for (const p of partsOf(n)) hides.add(p);
  }
  return { pose, hides };
}

/**
 * The scene of a card on this bike, with the barrel its facts pick and the scenes of the state labels (`StageContent.scenes`).
 * `planned`: the names content may use before they are built (the catalog's `PLANNED`; a test passes its own).
 */
export function cardScene(v: StageView, m: BikeModel, pick: BarrelPick, scenes: Record<string, LabelScene>, plannedNames: PlannedNames = PLANNED): CardScene {
  const has = (p: string) => m.has(p);
  // Unknown or planned names: whole bike, no highlight. Never block the card.
  const problems: string[] = [];
  const planned: string[] = [];
  for (const f of [...v.focus, ...(v.show ?? [])]) if (!NODES[f]) (plannedNames.nodes.includes(f) ? planned : problems).push(`node "${f}"`);
  if (v.view && !(VIEWS as readonly string[]).includes(v.view)) (plannedNames.views.includes(v.view) ? planned : problems).push(`view "${v.view}"`);
  const anim = animProblems(v.animation, plannedNames);
  problems.push(...anim.unknown);
  planned.push(...anim.planned);
  const fallback = problems.length > 0 || planned.length > 0;

  // How the bike is held, and what is off the bike. A step that sets or clears a label shows
  // the bike held during the step (in the stand while the clamp opens), and a part is hidden
  // only when it is off both before and after the step, so taking it off or putting it on shows.
  const unknownLabels: string[] = [];
  const after = sceneOf(v.labels, scenes, unknownLabels);
  const before = sceneOf(v.labelsBefore ?? v.labels, scenes, unknownLabels);
  const pose: Pose = after.pose !== 'ground' ? after.pose : before.pose;
  const hidden = new Set([...after.hides].filter((p) => before.hides.has(p)));

  // Focus: highlighted parts, and the parts that stay visible around them
  const focus = fallback ? [] : v.focus.filter((f) => f !== 'bike');
  const hot = new Set<string>();
  for (const f of focus) {
    const ps = pickedParts(f, pick, partsOf).filter(has);
    if (!ps.length) console.debug(`[stage] ${f} is not on this bike`);
    for (const p of ps) hot.add(p);
  }
  // Show: only the focus parts and these are drawn; every other part fades out and is then not drawn.
  // A card without show keeps the old rule (the rest of the bike stays, faded).
  const shown = v.show && !fallback
    ? addHeld(addHeld(shownParts(hot, v.show, (n) => pickedParts(n, pick, showPartsOf), has), BARREL_HOLDERS, has), HELD_PARTS, has)
    : null;
  const viewName = fallback ? 'whole_bike' : v.view ?? 'whole_bike';
  return {
    problems, planned, unknownLabels, focus, hot, shown, hidden,
    poseBefore: before.pose, poseAfter: after.pose, pose, viewName,
    ctxAll: viewName === 'whole_bike' || hot.size === 0,
    // where the derailleur rests on this card
    restGear: focus.includes('smallest_sprocket') ? 'smallest' : focus.includes('largest_sprocket') ? 'largest' : undefined,
  };
}

/**
 * What a playing clip adds to the card's scene: the parts it colours (Frame.colour, any colour) and the parts of its
 * Frame.scene.show are drawn as well as the card's own, with what holds them. `coloured`: the parts it colours, which
 * are drawn on a card without `show` too. Without either, the card's own scene.
 */
export function withClipScene(shown: Set<string> | null, fr: Pick<Frame, 'scene' | 'colour'>, m: BikeModel, pick: BarrelPick): { shown: Set<string> | null; coloured: Set<string> } {
  const has = (p: string) => m.has(p);
  const parts = (n: string) => pickedParts(n, pick, partsOf).filter(has);
  const coloured = new Set(Object.keys(fr.colour ?? {}).flatMap(parts));
  let s = shown && new Set(shown);
  if (s && (coloured.size || fr.scene?.show?.length)) {
    for (const p of coloured) s.add(p);
    for (const n of fr.scene?.show ?? []) for (const p of parts(n)) s.add(p);
    s = addHeld(addHeld(s, BARREL_HOLDERS, has), HELD_PARTS, has);
  }
  return { shown: s, coloured };
}
