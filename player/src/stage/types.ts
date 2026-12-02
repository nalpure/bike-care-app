// What the app tells a 3D stage to show (StageView) and what a stage offers (Stage). The 3D view
// (three-stage.ts) implements it; the placeholder in ui/stage.ts is the stand-in. Types only (the only import is the type `Pose`).
import type { Pose } from './registry.js';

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

/** The texts the 3D view needs from content, by node id. Made from the bundle by `stageContent` (registry.ts). */
/** What a state label changes in the scene while it is set (content/states.yaml `scene`). */
export interface LabelScene {
  /** how the bike is held */
  pose?: Pose;
  /** 3D nodes that are off the bike (not drawn) */
  hides?: string[];
}

export interface StageContent {
  nodes: Record<string, NodeText>;
  /** by state label id; a label without an entry changes nothing */
  scenes: Record<string, LabelScene>;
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
  /** session state labels (what is apart or not ready to ride) after this card */
  labels: string[];
  /** the labels before this card; a step that sets or clears one shows the change */
  labelsBefore?: string[];
  /** facts of the bike, so the scene can pick parts */
  facts: Record<string, unknown>;
}

export interface Stage {
  readonly el: HTMLElement;
  show(v: StageView): void;
  /** plays a button's solution animations in the same step */
  playSolution(anims: any[]): void;
  replay(): void;
  /** The whole bike turning slowly inside host (the garage's bike page). Only the 3D stage has it. */
  preview?(facts: Record<string, unknown>, host: HTMLElement, opts?: { name?: string }): void;
  endPreview?(): void;
  /** A still picture (PNG data URL) of a bike for lists; null when it cannot be drawn. */
  snapshot?(facts: Record<string, unknown>, width?: number, height?: number, name?: string): string | null;
}
