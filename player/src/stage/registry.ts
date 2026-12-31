// The 3D view's drawing tables: which meshes a node stands for (`NODE_PARTS`, `SPLIT_PARTS`, `HELD_PARTS`),
// the lookups on them and the pose names (`Pose`).
//
// Pure data and functions, no three.js. The names content may use (nodes, views, clips, motions) are in
// catalog/3d.ts, which `npm run check` reads too; the bike builder (bike.ts), the views (views.ts) and the
// clips (anim.ts) must provide every name listed there, and the tests in player/test/stage/ check that.

import { GROUP_NODES, NODES, POSES } from '../../../catalog/3d.js';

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
  // a brake disc comes off with its wheel, but is a node of its own (OWN_NODE)
  front_wheel: ['front_wheel', 'front_brake_disc'],
  rear_wheel: ['rear_wheel', 'rear_hub', 'rear_brake_disc'],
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

/** Parts of another node that a tap still names themselves. */
const OWN_NODE: readonly string[] = ['front_brake_disc', 'rear_brake_disc'];

/** The node a tapped part is shown as, on a card and in full screen: a sprocket as the sprockets, the upper wheel as the derailleur. */
export function previewNode(part: string): string {
  if (OWN_NODE.includes(part)) return part;
  for (const [node, parts] of Object.entries(NODE_PARTS)) if (node !== part && !GROUP_NODES.includes(node) && parts.includes(part)) return node;
  return part;
}
