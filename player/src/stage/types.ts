// What the app tells a 3D stage to show (StageView) and what a stage offers (Stage). The 3D view
// (three-stage.ts) implements it; the placeholder in ui/stage.ts is the stand-in. Types only, no imports. Everything
// here is plain data the screens hand over; the view never reads the content bundle.

/** What the user reads about a part (English; the app has no German yet), from the bundle's `nodes` (content/nodes.yaml). */
export interface NodeText {
  /** short tag shown on the part during a step */
  label: string;
  /** name shown when the part is tapped */
  name: string;
  /** other common names */
  aliases: string;
  /** what the part does, one sentence */
  about: string;
}

/**
 * What the set state labels change in the scene (content/states.yaml `scene`), looked up by core (`Content.scene`).
 * The view never sees the labels themselves.
 */
export interface LabelScene {
  /** how the bike is held: one of POSES (catalog/3d.ts; the check's rule unknown-pose rejects any other); none: on its wheels */
  pose?: string;
  /** 3D nodes that are off the bike (not drawn) */
  hides?: string[];
}

export interface StageView {
  /** the card this view belongs to; a new id restarts camera, focus and animation */
  id?: string;
  /** the button tapped on the card; a change stops a solution that is playing */
  chosen?: string;
  /** the bike's name, written on its frame */
  bike?: string;
  /** named 3D nodes to highlight */
  focus: string[];
  /** named 3D nodes drawn plain; the 3D view hides every part in neither focus nor show. Without `show`, the rest of the bike stays, faded */
  show?: string[];
  /** named camera position */
  view?: string;
  /** a generic motion on a node, or a named clip */
  animation?: any;
  /** what the set state labels change after this card; none: on its wheels, nothing off */
  scene?: LabelScene;
  /** the same before this card (none: as `scene`); a step that sets or clears a label shows the change */
  sceneBefore?: LabelScene;
  /** facts of the bike, so the scene can pick parts */
  facts: Record<string, unknown>;
}

/**
 * How the known geometry numbers and the drawn bike fit. `typed`: every number is drawn, or so nearly that nobody sees it.
 * Else the closest bike is drawn: `closest`: a real bike can have these numbers, but the drawing's own parts (its suspension
 * fork, tyres, battery) cannot follow. `contradiction`: no real bike has them all, so one is likely a typo.
 */
export type Fit = 'typed' | 'closest' | 'contradiction';

/** What the bike page shows. Handed over again on every redraw; the stage finds out what changed. */
export interface BikeScene {
  /** the bike's name, written on its frame */
  name?: string;
  /** a system's id (the bundle's `systems`), 'geometry', or null: the whole bike; also for a system the view does not know */
  look: string | null;
  /** the ids of the systems this bike shows: a tap on a part opens one of them */
  systems?: string[];
  /** the fact drawn as a measure while look is 'geometry', e.g. 'geometry.reach_mm' */
  measure?: string;
  /** what the measure's label says, e.g. '385 mm', '73°', '?' */
  measureText?: string;
  /** the measure's number is under the finger (a slider): a line sketch stands in for the bike, and the camera waits, until it lifts */
  sliding?: boolean;
  /** the fact whose answers are shown as numbered dots on the bike, numbered in this order (see `Stage.spotsFor`) */
  spots?: { fact: string; answers: string[] };
  /** a mark on the chain: service soon or due; only drawn while look is null */
  mark?: 'soon' | 'due';
  /** a part was tapped: its system's id. Not in 'geometry' and not while numbered dots are shown */
  onSystem?(id: string): void;
  onSpot?(answer: string): void;
  onMark?(): void;
  /** sideways swipe over the bike while look is 'geometry'; 1: on to the next measure (the finger moved left) */
  onSwipe?(dir: 1 | -1): void;
  /** the user turns or zooms the bike: called all the while. Not for the little it gives in 'geometry' */
  onTurn?(): void;
}

export interface Stage {
  readonly el: HTMLElement;
  show(v: StageView): void;
  /** plays a button's solution animations in the same step */
  playSolution(anims: any[]): void;
  replay(): void;
  /** The bike page's view inside host; called again on every redraw of the page. Only the 3D stage has it, and what follows. */
  bikePage?(facts: Record<string, unknown>, host: HTMLElement, scene: BikeScene): void;
  endBikePage?(): void;
  /** the answers of a fact that have a place on this bike (for `spots`); empty: none, so no numbers */
  spotsFor?(facts: Record<string, unknown>, fact: string, answers: string[]): string[];
  /**
   * The geometry the bike is drawn with, and how it fits the known numbers.
   * `numbers`: every measure as drawn, by fact; those not known are estimates, to place a knob with, never to show as numbers.
   */
  drawnGeometry?(facts: Record<string, unknown>): { fit: Fit; numbers: Record<string, number> };
  /** A still picture (PNG data URL) of a bike for lists, or of one of its systems as the bike page shows it (`look`); null when it cannot be drawn. */
  snapshot?(facts: Record<string, unknown>, width?: number, height?: number, name?: string, look?: string): string | null;
}
