// What the bike page shows of each system: which parts stay, from where the camera looks, which system a tapped part
// belongs to, and where the numbered dots of a question sit. Drawing data; pure but for the points read off the model.

import { Vector3 } from 'three';
import { BARREL_FACT, frontPlace } from './barrel.js';
import type { BikeModel } from './bike.js';
import type { BikeSpec, V3 } from './spec.js';
import { fitPose, type ViewPose } from './views.js';

export interface Look {
  /** the parts the camera frames; null: the whole bike */
  lead: string[] | null;
  /** how much of a part is drawn (0 to 1) */
  opacity(part: string): number;
  /** where the camera stands, in degrees: to the front of the drive side, and up */
  yaw: number;
  pitch: number;
  margin: number;
  /** vertical field of view in degrees; a small one draws almost without perspective */
  fov: number;
  /** the bike sways a little */
  sways: boolean;
}

interface SystemLook {
  lead: string[];
  /** more parts of the system: they stay too, but the camera does not frame them; a number dims them */
  also?: Record<string, number>;
  /** how much is left of every other part; 0: the system stands alone */
  rest?: number;
  yaw: number;
  pitch: number;
  margin: number;
}

const FOV = 26;
/** How much is left of the parts a look is not about. */
const REST = 0.1;

/**
 * The systems of the bundle (content/facts.yaml, `systems`) by id; one without an entry shows the whole bike. A part in
 * two of them belongs to the first one the bike has: the fork to the suspension, else to the frame.
 */
const SYSTEMS: Record<string, SystemLook> = {
  // from the side a fork is a stick: turned, both legs and the arch are seen. The wheel would hide it
  suspension: { lead: ['fork'], rest: 0, yaw: 50, pitch: 8, margin: 1.12 },
  frame: { lead: ['frame', 'frame_dropout', 'fork'], yaw: -16, pitch: 6, margin: 1.12 },
  cockpit: { lead: ['handlebar', 'brake_lever', 'shifter_rear'], also: { saddle: 1, seat_post: 1 }, yaw: 42, pitch: 22, margin: 1.12 },
  gears: {
    lead: ['chainring', 'crank', 'chain', 'cassette', 'smallest_sprocket', 'largest_sprocket', 'rear_derailleur', 'upper_pulley',
      'derailleur_hanger', 'h_screw', 'l_screw', 'b_screw', 'cable_bolt', 'rear_barrel'],
    also: { shift_cable: 0.35, shifter_rear: 1, front_barrel: 1 }, yaw: -28, pitch: 8, margin: 1.08,
  },
  brakes: { lead: ['brake_lever'], also: { handlebar: 0.35 }, yaw: 62, pitch: 16, margin: 1.7 },
  wheels: { lead: ['rear_wheel', 'front_wheel', 'rear_hub'], also: { front_brake_disc: 1, rear_brake_disc: 1 }, yaw: 34, pitch: 8, margin: 1.06 },
  esystem: { lead: ['motor'], yaw: -20, pitch: 8, margin: 1.5 },
};
/** The brakes of a bike with discs: these parts too, seen from the left, where the discs are. */
const DISC_BRAKES = ['front_brake_disc', 'rear_brake_disc', 'front_brake_caliper', 'rear_brake_caliper'];
const DISC_VIEW = { yaw: 145, pitch: 8, margin: 1.2 };

/** Which system a tap opens, where the looks alone do not say: a part in two looks, and parts no look frames. */
const TAP: Record<string, string> = {
  brake_lever: 'brakes', shifter_rear: 'gears', front_barrel: 'gears', shift_cable: 'gears',
  saddle: 'cockpit', seat_post: 'cockpit', kickstand: 'frame',
  ...Object.fromEntries(DISC_BRAKES.map((p) => [p, 'brakes'])),
};

/** The parts to look at while a question's numbered dots are shown. */
const ASKED = ['shift_cable', 'rear_barrel', 'front_barrel', 'rear_derailleur', 'upper_pulley', 'brake_lever', 'shifter_rear'];

/** `look`: a system's id, 'geometry' or null (the whole bike); `asking`: numbered dots are shown. */
export function lookOf(look: string | null, asking: boolean, B: BikeSpec): Look {
  const noStand = (f: (part: string) => number) => (part: string) => (part === 'stand_clamp' ? 0 : f(part));
  const whole = { lead: null, yaw: -10, pitch: 5, margin: 1.05, fov: FOV, sways: false };
  if (asking) return { ...whole, opacity: noStand((p) => (ASKED.includes(p) ? 1 : 0.28)) };
  if (look === 'geometry') {
    const frame = ['frame', 'frame_dropout', 'fork'];
    return { ...whole, yaw: 0, pitch: 0, margin: 1.1, fov: 7, opacity: noStand((p) => (frame.includes(p) ? 0.6 : 0.2)) };
  }
  const s = look !== null && Object.hasOwn(SYSTEMS, look) ? SYSTEMS[look] : undefined;
  if (!s || (look === 'esystem' && !B.motor) || (look === 'suspension' && B.forkKind !== 'susp')) return { ...whole, sways: true, opacity: noStand(() => 1) };
  // the right brake lever of a drop bar is one piece with the shifter; disc brakes are at the wheels, on the left
  const discs = look === 'brakes' && B.disc;
  const lead = [...s.lead, ...(look === 'brakes' && B.bar === 'drop' ? ['shifter_rear'] : []), ...(discs ? DISC_BRAKES : [])];
  const from = discs ? DISC_VIEW : s;
  return {
    lead, yaw: from.yaw, pitch: from.pitch, margin: from.margin, fov: FOV, sways: false,
    opacity: noStand((p) => (lead.includes(p) ? 1 : s.also?.[p] ?? s.rest ?? REST)),
  };
}

/** The camera that frames the points `pts` of a look in a picture: `tan` of half its height's angle, `aspect` width / height. */
export function lookPose(l: Look, pts: V3[], tan: number, aspect: number): ViewPose {
  const [yaw, pitch] = [(l.yaw * Math.PI) / 180, (l.pitch * Math.PI) / 180];
  return fitPose({ p: [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)], t: [0, 0, 0], space: 'bike' }, pts, tan, aspect, l.margin);
}

/** The system a part belongs to, of those the bike shows: what a tap on it opens. */
export function systemOf(part: string, shown: string[]): string | undefined {
  const owners = TAP[part] ? [TAP[part]] : Object.keys(SYSTEMS).filter((id) => SYSTEMS[id].lead.includes(part));
  return owners.find((id) => shown.includes(id));
}

/** The middle of the chain's upper run, halfway between the bottom bracket and the rear axle: where the service mark sits. */
export function chainMark(m: BikeModel): V3 {
  const x = m.spec.rx / 2;
  const pts = m.chainPoints();
  // the straight runs have no points of their own: look between two neighbours
  for (const [i, p] of pts.entries()) {
    const q = pts[(i + 1) % pts.length];
    const k = (x - p[0]) / (q[0] - p[0]);
    const y = p[1] + (q[1] - p[1]) * k;
    if (k >= 0 && k <= 1 && y > m.spec.bby) return [x, y, p[2] + (q[2] - p[2]) * k];
  }
  return [x, m.spec.bby, m.spec.chainline];
}

const PLACES = ['derailleur', 'shifter', 'inline'];

/**
 * The answers of a fact that have a place on this bike. Only the barrel adjuster has places; a bike without a rear
 * derailleur has no barrel (barrel.ts).
 */
export function spotsFor(B: BikeSpec, fact: string, answers: string[]): string[] {
  if (fact !== BARREL_FACT || B.gears !== 'derailleur') return [];
  return answers.filter((a) => PLACES.includes(a));
}

/**
 * Where an answer's place is on the bike (bike space): on the barrel drawn there (barrel.ts). The front one is at the
 * shifter of a flat bar and in the cable of a drop bar; the other of these two places has no barrel in the drawing, so
 * its dot sits on the shifter itself, or halfway along the cable.
 */
export function spotPoint(m: BikeModel, answer: string): V3 {
  const barrel = (part: string) => m.bike.worldToLocal(m.anchors.get(part)!.getWorldPosition(new Vector3())).toArray() as V3;
  if (answer === 'derailleur') return barrel('rear_barrel');
  if (answer === frontPlace(m.spec.bar)) return barrel('front_barrel');
  return answer === 'shifter' ? m.spec.S : m.cableRoute[Math.floor(m.cableRoute.length * 0.45)];
}

/** Points of the picture (px) moved apart, each pair along the line between them, until none is closer than `gap`. */
export function apart(points: Array<[number, number]>, gap: number): Array<[number, number]> {
  const out = points.map(([x, y]) => [x, y] as [number, number]);
  // moving one pair may bring another one together: a few rounds settle three dots
  for (let round = 0; round < 8; round++) {
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) {
      const [p, q] = [out[i], out[j]];
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d >= gap) continue;
      const [ux, uy] = d > 0.01 ? [(q[0] - p[0]) / d, (q[1] - p[1]) / d] : [1, 0];
      const push = (gap - d) / 2;
      out[i] = [p[0] - ux * push, p[1] - uy * push];
      out[j] = [q[0] + ux * push, q[1] + uy * push];
    }
  }
  return out;
}
