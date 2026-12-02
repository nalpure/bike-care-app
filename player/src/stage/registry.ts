// The 3D view's drawing tables: which meshes a node stands for (`NODE_PARTS`, `SPLIT_PARTS`, `HELD_PARTS`),
// the lookups on them, the pose names (`Pose`) and `stageContent`, which takes the texts and the scenes of the state
// labels (content/states.yaml `scene`) from the bundle.
//
// Pure data and functions, no three.js. The names content may use (nodes, views, clips, motions) are in
// catalog/3d.ts, which `npm run check` reads too; the bike builder (bike.ts), the views (views.ts) and the
// clips (anim.ts) must provide every name listed there, and the tests in player/test/stage/ check that.

import { GROUP_NODES, NODES, POSES, POSITIONS } from '../../../catalog/3d.js';
import type { StageContent } from './types.js';

/**
 * Which atomic parts a node stands for. A node not listed here is one part of the same name.
 * `bike` stands for every part of the bike.
 *
 * `frame_dropout` (the last 13 cm of both stays and the dropout plates) and `rear_hub` (axle, hub
 * shell, flanges, freehub body) are parts of their own so that `rear_end` can show them without the
 * rest of the frame and the wheel. They are not nodes: `frame` and `rear_wheel` still stand for
 * the whole frame and the whole wheel.
 */
export const NODE_PARTS: Record<string, string[]> = {
  frame: ['frame', 'frame_dropout'],
  rear_wheel: ['rear_wheel', 'rear_hub'],
  cassette: ['cassette', 'smallest_sprocket', 'largest_sprocket'],
  rear_derailleur: ['rear_derailleur', 'upper_pulley'],
  drivetrain: [
    'chainring', 'crank', 'chain', 'cassette', 'smallest_sprocket', 'largest_sprocket',
    'rear_derailleur', 'upper_pulley', 'derailleur_hanger', 'h_screw', 'l_screw', 'b_screw', 'cable_bolt', 'rear_barrel',
  ],
  rear_end: ['frame_dropout', 'rear_hub'],
  // the barrel the fact drive.barrel_adjuster picks (barrel.ts); both while it is unknown
  barrel_adjuster: ['rear_barrel', 'front_barrel'],
};

/**
 * The parts that are cut out of another part, and the part they are cut from. They share the parent's centre and
 * context. Wherever you need the whole frame or wheel, use `partsOf('frame')` / `partsOf('rear_wheel')`.
 */
export const SPLIT_PARTS: Record<string, string> = { frame_dropout: 'frame', rear_hub: 'rear_wheel' };

/**
 * Small parts drawn whenever one of their holders is drawn, though content does not name them (visibility.ts,
 * addHeld; the barrel adjusters have their own list, barrel.ts). Marking the holder does not mark them.
 */
export const HELD_PARTS: Record<string, string[]> = {
  cable_bolt: ['rear_derailleur'],
};

/**
 * How the bike is held: the ways a state label may set (`POSES`, catalog/3d.ts), ground (on its wheels) and parked
 * (on its wheels, leaning on a wall; only the clip park-at-wall sets it, no state label does).
 */
export type Pose = (typeof POSES)[number] | 'ground' | 'parked';

export function partsOf(node: string): string[] {
  return NODE_PARTS[node] ?? [node];
}

/** Parts of the work stand, not of the bike: `show: [bike]` does not draw them. */
export const STAND_PARTS: readonly string[] = ['stand_clamp'];

let bikeParts: string[] | null = null;

/**
 * What a node in a card's `show` draws: `bike` is every part of the bike (every node's parts, without the
 * work stand's), anything else `partsOf`. Only for `show`: `focus: [bike]` still marks nothing, and
 * `partsOf('bike')` stays `['bike']` (an animation on `bike` moves the whole bike, anim.ts).
 */
export function showPartsOf(node: string): string[] {
  if (node !== 'bike') return partsOf(node);
  bikeParts ??= [...new Set(Object.keys(NODES).filter((n) => n !== 'bike').flatMap(partsOf))].filter((p) => !STAND_PARTS.includes(p));
  return bikeParts;
}

/** The node a tapped part is shown as in the garage preview: a sprocket as the sprockets, the upper wheel as the derailleur. */
export function previewNode(part: string): string {
  for (const [node, parts] of Object.entries(NODE_PARTS)) if (node !== part && !GROUP_NODES.includes(node) && parts.includes(part)) return node;
  return part;
}

/** The part's model name from the bike's facts (see NodeInfo.model_fact), or '' when unknown. */
export function modelOf(node: string, facts: Record<string, unknown>): string {
  const f = NODES[node]?.model_fact;
  if (!f) return '';
  return (Array.isArray(f) ? f : [f])
    .map((k) => facts[k])
    .filter((v): v is string | number => (typeof v === 'string' && v.trim() !== '' && v !== 'unknown') || typeof v === 'number')
    .map((v) => String(v).trim())
    .join(' ');
}

/**
 * What the 3D view reads from the bundle: the part texts (`nodes`, content/nodes.yaml; English, by node id) and the scene of
 * each state label that has one (`states[].scene`, content/states.yaml).
 */
export function stageContent(bundle: { nodes?: any[]; states?: any[] }): StageContent {
  const nodes: StageContent['nodes'] = {};
  for (const n of bundle.nodes ?? []) nodes[n.id] = { label: n.label.en, name: n.name.en, aliases: n.aliases.en, about: n.about.en };
  const scenes: StageContent['scenes'] = {};
  // A positional label (`wheel_out.<pos>`) is set as `wheel_out.front` or `.rear`: its scene is stored once per position,
  // with the position filled into its nodes, so the card-to-scene mapping only meets catalog names.
  for (const s of bundle.states ?? []) {
    if (!s.scene) continue;
    if (!s.id.includes('<pos>')) scenes[s.id] = s.scene;
    else for (const p of POSITIONS) scenes[s.id.replaceAll('<pos>', p)] = { ...s.scene, ...(s.scene.hides ? { hides: s.scene.hides.map((n: string) => n.replaceAll('<pos>', p)) } : {}) };
  }
  return { nodes, scenes };
}
