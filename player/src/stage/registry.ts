// The 3D view's drawing tables: which meshes a node stands for (`NODE_PARTS`, `SPLIT_PARTS`, `HELD_PARTS`),
// what a session state label changes in the scene (`LABEL_SCENES`) and the lookups on them.
//
// Pure data and functions, no three.js. The names content may use (nodes, views, clips, motions) are in
// catalog/3d.ts, which `npm run check` reads too; the bike builder (bike.ts), the views (views.ts) and the
// clips (anim.ts) must provide every name listed there, and the tests in player/test/stage/ check that.

import { GROUP_NODES, NODES } from '../../../catalog/3d.js';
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
 * How the bike is held: ground (on its wheels), stand, hung, flipped (upside down), parked (on its wheels, leaning on a
 * wall; only the clip park-at-wall sets it, no state label does).
 */
export type Pose = 'ground' | 'stand' | 'hung' | 'flipped' | 'parked';

/**
 * What a session state label changes in the scene. The content has no label -> scene mapping
 * yet (request R-05); until it does, the player keeps it here. An unknown label changes
 * nothing and logs a warning.
 */
export const LABEL_SCENES: Record<string, { pose?: Pose; hides?: string[] }> = {
  bike_in_stand: { pose: 'stand' },
  bike_hung: { pose: 'hung' },
  bike_upside_down: { pose: 'flipped' },
};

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

/** The part texts of the bundle (`nodes`, from content/nodes.yaml) as the 3D view reads them: English, by node id. */
export function stageContent(bundle: { nodes?: any[] }): StageContent {
  const nodes: StageContent['nodes'] = {};
  for (const n of bundle.nodes ?? []) nodes[n.id] = { label: n.label.en, name: n.name.en, aliases: n.aliases.en, about: n.about.en };
  return { nodes };
}
