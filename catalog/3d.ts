// The 3D catalog: every 3D name content may use (nodes, groups, views, clips, motions, poses), as plain data.
//
// Read directly by `npm run check` (tools/lib/content.ts, so content is checked against the names the 3D
// view really has) and by the 3D view (player/src/stage/). Nothing to export or regenerate.
// It imports nothing at all, and has no functions: tools/test/imports.test.ts enforces that, so any area may import it.
// The 3D view must build every name listed here (bike builder, views, clips); the tests in player/test/stage/ check that.
//
// The texts shown when a part is tapped (label, name, other names, what it does), English and German, are in
// content/nodes.yaml; the check wants one entry per node listed here (rule node-text), and the 3D view gets them
// from the bundle. `model_fact` stays here: it is drawing data for the garage preview, not a text.

export interface NodeInfo {
  /**
   * The text fact(s) holding this part's model name ("Shimano XT RD-M8100"), shown in small
   * text under the name in the garage preview when known. Several facts are joined by spaces.
   */
  model_fact?: string | string[];
}

export const NODES: Record<string, NodeInfo> = {
  bike: {},
  frame: { model_fact: ['bike.brand', 'bike.model', 'bike.line'] },
  fork: {},
  front_wheel: {},
  rear_wheel: {},
  saddle: {},
  seat_post: {},
  handlebar: {},
  brake_lever: {},
  kickstand: {},
  stand_clamp: {},
  motor: {},
  chainring: { model_fact: 'drive.crankset_model' },
  crank: { model_fact: 'drive.crankset_model' },
  chain: { model_fact: 'drive.chain_model' },
  cassette: { model_fact: 'drive.cassette_model' },
  smallest_sprocket: {},
  largest_sprocket: {},
  rear_derailleur: { model_fact: 'drive.rear_derailleur_model' },
  derailleur_hanger: {},
  upper_pulley: {},
  h_screw: {},
  l_screw: {},
  cable_bolt: {},
  b_screw: {},
  barrel_adjuster: {},
  rear_barrel: {},
  front_barrel: {},
  shift_cable: {},
  drivetrain: {},
  rear_end: {},
  shifter_rear: { model_fact: 'drive.shifter_model' },
};

/** Nodes that only group parts for `show` and `focus`: no part is "its own" one, so a tap never means them. */
export const GROUP_NODES: readonly string[] = ['drivetrain', 'rear_end'];

/** Named camera positions. */
export const VIEWS = [
  'whole_bike',
  'drive_side',
  'derailleur_from_behind',
  'hanger_from_behind',
  'derailleur_side_close',
  'barrel_adjuster_close',
  'handlebar_from_above',
  'chain_close',
] as const;

/** Named animation clips (see anim.ts). */
export const CLIPS = [
  'shift-to-smallest',
  'shift-to-largest',
  'shift-through-gears',
  'shift-test-ride',
  'limit-screw-align',
  'limit-push-past',
  'b-gap-adjust',
  'cable-tension-shift',
  'hanger-bend',
  'barrel-tour',
  'park-at-wall',
] as const;

/** Generic motions on any node. */
export const MOTIONS = ['rotate', 'push', 'pull', 'slide', 'squeeze', 'remove', 'insert'] as const;

/**
 * The ways of holding the bike that a state label may set (`scene.pose` in content/states.yaml). `ground` (on its
 * wheels) is the default and `parked` (leaning on a wall) only the clip park-at-wall sets; neither is listed here.
 */
export const POSES = ['stand', 'hung', 'upside_down'] as const;

/**
 * Names content needs before the 3D view has built them. Content may use a planned name: `npm run check` accepts it
 * and lists it per flow as a 3D to-do (build/report.md), and the 3D view shows "3D view not ready" on a card that
 * names one (no highlight, no animation). A planned name is not also in `NODES`, `VIEWS` or `CLIPS`: those mean
 * built (the tests prove each is). Once the view builds it, move it from here to its built list (a node also gets
 * its texts in content/nodes.yaml). A `<pos>` name is listed as `front_x` and `rear_x`, each. Empty until content
 * asks for a name that is not built.
 */
export const PLANNED: { nodes: readonly string[]; views: readonly string[]; clips: readonly string[] } = { nodes: [], views: [], clips: [] };

/**
 * What `<pos>` in a 3D name stands for: content writes `<pos>_wheel` once for both wheels, core fills in the run's
 * position (front_wheel or rear_wheel), so the 3D view never sees `<pos>`; the check wants a name here for each
 * position. Keep these the same words as `params.pos` in content and the `.front` / `.rear` of state labels.
 */
export const POSITIONS = ['front', 'rear'] as const;
