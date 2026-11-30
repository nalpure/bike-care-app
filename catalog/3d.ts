// The 3D catalog: every 3D name content may use (nodes, groups, views, clips, motions), as plain data.
//
// Read directly by `npm run check` (tools/lib/content.ts, so content is checked against the names the 3D
// view really has) and by the 3D view (player/src/stage/). Nothing to export or regenerate.
// It imports nothing at all, and has no functions: tools/test/imports.test.ts enforces that, so any area may import it.
// The 3D view must build every name listed here (bike builder, views, clips); the tests in player/test/stage/ check that.
//
// Part names, other names and the one-line "what it does" are shown when the user taps a part.
// They describe the part only, never how to repair it (request R-06).

export interface NodeInfo {
  /** short tag shown on the part during a step */
  label: string;
  /** name shown when the part is tapped */
  name: string;
  /** other common names */
  aliases: string;
  /** what the part does, one sentence */
  about: string;
  /**
   * The text fact(s) holding this part's model name ("Shimano XT RD-M8100"), shown in small
   * text under the name in the garage preview when known. Several facts are joined by spaces.
   */
  model_fact?: string | string[];
}

export const NODES: Record<string, NodeInfo> = {
  bike: { label: 'Bike', name: 'The whole bike', aliases: 'Drag to turn it, pinch to zoom.', about: 'Tap any part to see its name.' },
  frame: { label: 'Frame', name: 'Frame', aliases: 'Main frame and rear triangle', about: 'Everything else is fixed to it.', model_fact: ['bike.brand', 'bike.model', 'bike.line'] },
  fork: { label: 'Fork', name: 'Fork', aliases: 'Holds the front wheel', about: 'Steers the bike. On mountain bikes it also absorbs bumps.' },
  front_wheel: { label: 'Front wheel', name: 'Front wheel', aliases: 'Rim, tyre and spokes', about: 'Turns with the handlebar.' },
  rear_wheel: { label: 'Rear wheel', name: 'Rear wheel', aliases: 'Rim, tyre and spokes', about: 'Carries the sprockets on its hub and drives the bike.' },
  saddle: { label: 'Saddle', name: 'Saddle', aliases: 'Also called the seat', about: 'Where you sit.' },
  seat_post: { label: 'Seat post', name: 'Seat post', aliases: 'The tube that holds the saddle', about: 'Sets the saddle height.' },
  handlebar: { label: 'Handlebar', name: 'Handlebar and stem', aliases: 'Cockpit', about: 'Holds the shifters and brake levers.' },
  brake_lever: { label: 'Brake lever', name: 'Brake levers', aliases: 'One on each side of the handlebar', about: 'Pull them to brake.' },
  kickstand: { label: 'Kickstand', name: 'Kickstand', aliases: 'Also called the side stand', about: 'Holds the bike upright when parked.' },
  stand_clamp: { label: 'Clamp', name: 'Work stand clamp', aliases: 'Part of the work stand', about: 'Holds the bike by the seat post.' },
  motor: { label: 'Motor', name: 'Motor and battery', aliases: 'E-bike drive', about: 'Helps you pedal. Work on it belongs in a shop.' },
  chainring: { label: 'Chainring', name: 'Chainring', aliases: 'The front gear', about: 'Where your pedalling force enters the chain.', model_fact: 'drive.crankset_model' },
  crank: { label: 'Crank', name: 'Crank and pedal', aliases: 'Crank arm', about: 'Turns the chainring when you pedal.', model_fact: 'drive.crankset_model' },
  chain: { label: 'Chain', name: 'Chain', aliases: 'Part of the drivetrain', about: 'Runs around the chainring, a sprocket and the derailleur.', model_fact: 'drive.chain_model' },
  cassette: { label: 'Sprockets', name: 'Sprockets', aliases: 'Also called the cassette, cogs or rear gears', about: 'The stack of rear gears the chain moves across.', model_fact: 'drive.cassette_model' },
  smallest_sprocket: { label: 'Smallest sprocket', name: 'Smallest sprocket', aliases: 'The hardest gear', about: 'The outermost sprocket, furthest from the spokes.' },
  largest_sprocket: { label: 'Largest sprocket', name: 'Largest sprocket', aliases: 'The easiest gear', about: 'The innermost sprocket, closest to the spokes.' },
  rear_derailleur: { label: 'Derailleur', name: 'Rear derailleur', aliases: 'Also called the rear mech', about: 'Moves the chain from sprocket to sprocket.', model_fact: 'drive.rear_derailleur_model' },
  derailleur_hanger: { label: 'Hanger', name: 'Derailleur hanger', aliases: 'Also called the dropout', about: 'The small plate that holds the derailleur on the frame.' },
  upper_pulley: { label: 'Upper wheel', name: 'Upper jockey wheel', aliases: 'Also called the guide pulley', about: 'The upper of the two small toothed wheels on the derailleur.' },
  h_screw: { label: 'H', name: 'Limit screw H', aliases: 'Marked H on the derailleur', about: 'Sets how far out the derailleur can go.' },
  l_screw: { label: 'L', name: 'Limit screw L', aliases: 'Marked L on the derailleur', about: 'Sets how far in, towards the spokes, the derailleur can go.' },
  cable_bolt: { label: 'Cable bolt', name: 'Cable clamp bolt', aliases: 'Also called the cable anchor bolt', about: 'Clamps the gear cable to the derailleur.' },
  b_screw: { label: 'B screw', name: 'B screw', aliases: 'Also called the B-tension screw', about: 'Sets the gap between the upper wheel and the sprockets.' },
  barrel_adjuster: { label: 'Barrel adjuster', name: 'Barrel adjuster', aliases: 'Also called the cable adjuster', about: 'Changes the cable tension in small steps.' },
  rear_barrel: { label: 'Barrel adjuster', name: 'Barrel adjuster at the derailleur', aliases: 'Also called the cable adjuster', about: 'Changes the cable tension in small steps.' },
  front_barrel: { label: 'Barrel adjuster', name: 'Barrel adjuster at the front', aliases: 'On the shifter, or in the cable near the handlebar', about: 'Changes the cable tension in small steps.' },
  shift_cable: { label: 'Cable', name: 'Gear cable', aliases: 'Inner wire in its housing', about: 'Carries the pull from the shifter to the derailleur.' },
  drivetrain: { label: 'Drivetrain', name: 'Drivetrain', aliases: 'Chainring, chain, sprockets and derailleur', about: 'Everything that turns pedalling into driving the rear wheel.' },
  rear_end: { label: 'Rear end', name: 'Rear end of the frame', aliases: 'Stay ends, dropouts and rear hub', about: 'Where the rear wheel and the derailleur hanger are held.' },
  shifter_rear: { label: 'Shifter', name: 'Right shifter', aliases: 'Also called the shift lever', about: 'Pulls or releases the gear cable.', model_fact: 'drive.shifter_model' },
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
