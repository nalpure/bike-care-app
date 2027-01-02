// Spec: constants, BikeSpec and bikeSpec(facts) (which bike to draw), the cassette, the geometry
// facts, and the frame-point helpers (grip, battery line, stays).
// Session area: shared by everything; session C (cassette, chain line) and E (frame, bar) edit here.

import { MOUNTS as M } from './mounts.js';
import { nearest } from './nearest.js';
import type { Fit } from './types.js';

export const TAU = Math.PI * 2;
export const HP = Math.PI / 2;
export const PITCH = 0.0254;
export const rOf = (teeth: number) => PITCH / (2 * Math.sin(Math.PI / teeth));
export const LIFT = 0.3;
export const GROUND = -0.03;
/**
 * B gap on the largest sprocket (pitch circle to pitch circle), set by the B screw: right (5.5 mm),
 * too big (11 mm, twice the right one), too small (2 mm). Drawing values, not a setting to rely on.
 */
export const GAP_OK = 0.011;
export const GAP_BIG = 0.022;
export const GAP_SMALL = 0.004;
/** the derailleur pulleys' pitch radius (where the chain's pins run): 11 teeth (rd-rig.ts) */
export const RP = rOf(11);
/** chainring thickness (1.8 mm); its back face lies on the library crank's spider */
export const RING_T = 1.8 / 500;
export const DEG = Math.PI / 180;
/**
 * The frame tubes' radii: the same on every kind of bike, after the FEHE hardtail (down tube 45 mm across, top tube 32,
 * head tube 49). `seat` is the seat tube below the top tube, `shell` the bottom bracket's. Drawing values.
 */
export const TUBE = { down: 0.045, top: 0.032, seat: 0.034, head: 0.049, shell: 0.047 };
/** The stays' radii, and how far from the rear axle their centre lines end, inside the dropout. */
export const STAY_R = { chain: 0.016, seat: 0.0155 };
export const SOCKET = 0.078;

export type V2 = [number, number];
export type V3 = [number, number, number];

export interface BikeSpec {
  kind: 'city' | 'road' | 'mountain';
  bar: 'drop' | 'riser' | 'flat';
  /** how the known geometry numbers and the drawn bike fit (`Fit`) */
  fit: Fit;
  forkKind: 'susp' | 'rigid';
  /** suspension fork: how far its lower half is slid out from the library's rest (longer fork; negative: in), and where the library fork goes */
  forkSlide: number;
  forkXf: Xf;
  gears: 'derailleur' | 'hub' | 'single' | 'gearbox';
  motor: boolean;
  /** disc brakes at both wheels (brake.ts) */
  disc: boolean;
  /** brakes.actuation is hydraulic: a flat or riser bar keeps its stand-in levers (the library's are cable levers), the calipers have no arm */
  hydraulic: boolean;
  kickstand: boolean;
  /** frame colour from bike.colour (#rrggbb), or null for the theme's part colour */
  colour: string | null;
  /** rear axle x and both axles' height, tyre radius, front axle x, bottom bracket height */
  rx: number;
  huby: number;
  rt: number;
  FX: number;
  bby: number;
  cassette: number[];
  chainring: number;
  tt: number;
  n: number;
  /** distance between sprockets, and the thickness of one (scene units) */
  sp: number;
  sprT: number;
  zs: number[];
  rs: number[];
  rc: number;
  /** outer width of the chain, by number of speeds (scene units) */
  chainW: number;
  /** z of the chainring, and of the cassette's middle: the library crank's spider face plus half the ring */
  chainline: number;
  /** z of the rear dropouts (±) and the derailleur hanger: just outside the smallest sprocket */
  zDrop: number;
  /** top of the seat tube, top and bottom of the head tube */
  ST: V2;
  HT: V2;
  HB: V2;
  /** where the down tube meets the head tube: 25 mm above its bottom, so the tyre clears the tube as on a real bike */
  DT: V2;
  /** up the seat tube (backwards), unit; the saddle's clamp on the post, and the saddle's highest point (it rests on it upside down) */
  seatD: V2;
  saddleH: V2;
  saddleRest: V2;
  /** the stem, and a drop bar with its levers: library space -> bike space (see cockpitXf); the flat bar, its grips and what sits on them (barXf; not for drop bars); the spacers under the stem */
  xf: Xf;
  barXf: Xf;
  spacer: number;
  /** handlebar clamp (the stem's), right shifter (on flat and riser bars only the spot its tags point at: the real
   *  shifter is placed by gripFit, grip.ts), highest point of the bar (the bike rests on it upside down) */
  C: V2;
  S: V3;
  barTop: V2;
}

/** A turn about z, then a shift, in the side plane: c = cos, s = sin. */
export interface Xf { c: number; s: number; tx: number; ty: number }

/**
 * Where the library's cockpit goes (the road stem with its drop bar and levers, or the touring stem, bar and grips): the stem's foot sits on the head tube's top HT (lifted by `spacer` along the
 * steering axis) and the whole piece is turned from the library's head angle (71 deg) to this bike's. The library bar, the
 * stem's clamp and the grips keep their real size; only this turn and shift follow the bike's geometry.
 */
export function cockpitXf(HT: V2, ha: number, spacer: number, drop: boolean): Xf {
  const { footT } = drop ? M.drop : M.stem;
  const foot: V2 = [M.stem.axisP[0] + M.stem.axisD[0] * footT, M.stem.axisP[1] + M.stem.axisD[1] * footT];
  return steerXf(foot, [HT[0] - Math.cos(ha) * spacer, HT[1] + Math.sin(ha) * spacer], ha);
}

/** The library's steering axis turned to the head angle `ha`, with its point `from` on the bike's point `to`. */
function steerXf(from: ArrayLike<number>, to: V2, ha: number): Xf {
  const rot = Math.PI - ha - Math.atan2(M.stem.axisD[1], M.stem.axisD[0]);
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return { c, s, tx: to[0] - (c * from[0] - s * from[1]), ty: to[1] - (s * from[0] + c * from[1]) };
}

/**
 * How far the library's flat bar is turned in the stem's clamp (radians, about z, positive turns forward into up and back).
 * The source model holds its grips forward and up of the clamp; turned by this they sit backwards and up, as on most
 * bikes: mirrored front to back, then 10 deg less, so they point a little more up. Drawing data.
 */
const BAR_ROLL = (() => {
  const gx = (M.grip.axisIn[0] + M.grip.axisOut[0]) / 2 - M.stem.clamp[0];
  const gy = (M.grip.axisIn[1] + M.grip.axisOut[1]) / 2 - M.stem.clamp[1];
  return Math.PI - 2 * Math.atan2(gy, gx) - 10 * DEG;
})();

/** The flat bar, its grips, levers and shifter: library space -> bike space, the stem's xf after BAR_ROLL about the clamp. */
export function barXf(xf: Xf): Xf {
  const r = Math.atan2(xf.s, xf.c) + BAR_ROLL;
  const [cx, cy] = M.stem.clamp;
  const c = Math.cos(BAR_ROLL);
  const s = Math.sin(BAR_ROLL);
  // the clamp stays put: p -> xf(roll(p - clamp) + clamp), so the shift is xf of (clamp - roll(clamp))
  const [tx, ty] = xfPt(xf, [cx - (c * cx - s * cy), cy - (s * cx + c * cy)]);
  return { c: Math.cos(r), s: Math.sin(r), tx, ty };
}

/**
 * The drive-side grip, drawn as a plain cylinder (the other is its mirror in z): its axis from the inner end `a` to the
 * outer end `b`, measured on the library grip and placed by the bar's `bx`, and its radius, the library grip's at its
 * highest point. Drawing data.
 */
export function gripAxis(bx: Xf): { a: V3; b: V3; r: number } {
  const { axisIn, axisOut, gripIn, gripOut, rest } = M.grip;
  const t = (rest[2] - gripIn) / (gripOut - gripIn);
  const r = Math.hypot(rest[0] - (axisIn[0] + (axisOut[0] - axisIn[0]) * t), rest[1] - (axisIn[1] + (axisOut[1] - axisIn[1]) * t));
  return { a: [...xfPt(bx, axisIn), gripIn], b: [...xfPt(bx, axisOut), gripOut], r };
}

/** A drop bar's curve from the side, from its clamp round the bend to its lower end; `xf` is the stem's. */
export const dropBar = (xf: Xf): V2[] => [M.drop.clamp, ...M.drop.bend].map((p) => xfPt(xf, p));

/** The highest point of the grip's cylinder (x, y): its rest when the bike is flipped, on the rim of its higher end. */
function gripTop(bx: Xf): V2 {
  const { a, b, r } = gripAxis(bx);
  const top = a[1] > b[1] ? a : b;
  const dy = (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  return [top[0], top[1] + r * Math.sqrt(1 - dy * dy)];
}

/**
 * The steering axis: through the head tube's bottom `p` (HB, z = 0), `d` the unit direction up the head tube to HT.
 * The fork and the cockpit sit on it (cockpitXf puts the stem's axis on the head tube); BikeModel.setSteer turns about it.
 */
export function steerAxis(B: { HB: V2; HT: V2 }): { p: V3; d: V3 } {
  const { HB, HT } = B;
  const l = Math.hypot(HT[0] - HB[0], HT[1] - HB[1]);
  return { p: [HB[0], HB[1], 0], d: [(HT[0] - HB[0]) / l, (HT[1] - HB[1]) / l, 0] };
}

/** A library-space point (x, y) in bike space. */
export const xfPt = (f: Xf, p: ArrayLike<number>): V2 => [f.c * p[0] - f.s * p[1] + f.tx, f.s * p[0] + f.c * p[1] + f.ty];

/**
 * Common cassettes, one row per kind of bike and number of speeds. DRAWING DATA, not facts: the
 * tooth counts only decide what the 3D view shows and are never given as a part's compatibility
 * (CLAUDE.md, safety values). Where I am not sure of the exact real sequence, the sequence is a plausible
 * spread with the right first and last tooth.
 */
const CASSETTES: Record<BikeSpec['kind'], Record<number, number[]>> = {
  road: {
    8: [11, 13, 15, 17, 19, 21, 24, 28],
    9: [11, 12, 13, 15, 17, 19, 21, 24, 28],
    10: [11, 12, 14, 16, 18, 20, 23, 26, 29, 32],
    11: [11, 12, 13, 14, 16, 18, 20, 22, 25, 28, 32],
    12: [11, 12, 13, 14, 15, 17, 19, 21, 24, 27, 30, 34],
  },
  city: {
    7: [14, 16, 18, 20, 22, 24, 28],
    8: [11, 13, 15, 17, 20, 23, 27, 32],
    9: [11, 13, 15, 17, 20, 23, 26, 30, 34],
    10: [11, 13, 15, 17, 19, 21, 24, 28, 32, 36],
  },
  mountain: {
    8: [11, 13, 15, 18, 21, 24, 28, 32],
    9: [11, 13, 15, 17, 20, 23, 26, 30, 34],
    10: [11, 13, 15, 17, 19, 21, 24, 28, 32, 36],
    11: [11, 13, 15, 17, 19, 21, 24, 28, 32, 37, 42],
    12: [10, 12, 14, 16, 18, 21, 24, 28, 33, 39, 45, 51],
  },
};

/** `n` tooth counts spread evenly (geometric, so the small sprockets stay close) from `first` to `last`. */
function spread(first: number, last: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    let t = Math.round(first * Math.pow(last / first, i / Math.max(1, n - 1)));
    if (i && t <= out[i - 1]) t = out[i - 1] + 1;
    out.push(t);
  }
  return out;
}

/**
 * The sprockets to draw (smallest first) for a kind of bike and a number of speeds.
 * Rule: take the row of the table above with the same kind and speeds. For other speeds (5, 6, 13)
 * take the row with the nearest speeds (the larger one on a tie) and spread `n` tooth counts
 * evenly between its smallest and largest. If `model` (drive.cassette_model) contains a range such
 * as `11-34` or `11–42`, use the same row, stretched to that first and last tooth; a range that
 * cannot be a cassette (first below 9, last above 55, or too narrow for `n` sprockets) is ignored.
 * One sprocket (hub gear, single speed): 18 teeth.
 */
export function cassetteFor(kind: BikeSpec['kind'], n: number, model?: unknown): number[] {
  if (n <= 1) return [18];
  const rows = CASSETTES[kind];
  const speeds = Object.keys(rows).map(Number);
  const near = speeds.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) || (Math.abs(b - n) === Math.abs(a - n) && b > a) ? b : a));
  const row = rows[near];
  let first = row[0];
  let last = row[row.length - 1];
  const range = typeof model === 'string' ? /(?<!\d)(\d{2})\s*[-–]\s*(\d{2})(?!\d)/.exec(model) : null;
  if (range) {
    const [f, l] = [Number(range[1]), Number(range[2])];
    if (f >= 9 && l <= 55 && l - f >= n - 1) {
      first = f;
      last = l;
    }
  }
  if (near === n && first === row[0] && last === row[row.length - 1]) return row.slice();
  // the table's shape (or, for other speeds, an even spread), stretched to the first and last tooth
  const base = near === n ? row : spread(row[0], row[row.length - 1], n);
  const out = base.map((t) => Math.round(first + ((t - base[0]) / (base[n - 1] - base[0])) * (last - first)));
  for (let i = 1; i < n; i++) if (out[i] <= out[i - 1]) out[i] = out[i - 1] + 1;
  return out;
}

const known = (v: unknown) => v !== undefined && v !== null && v !== 'unknown' && v !== '';

/** A bike's geometry table, as makers publish it (mm and degrees). It fixes both axles, the frame's points and the fork's length. */
export interface GeometryTable {
  stack_mm: number;
  reach_mm: number;
  head_tube_mm: number;
  head_angle_deg: number;
  seat_angle_deg: number;
  seat_tube_mm: number;
  chainstay_mm: number;
  wheelbase_mm: number;
  bb_drop_mm: number;
}

/**
 * Plausible ranges for the geometry facts, from published geometry tables of road, gravel, city, trekking and
 * mountain bikes. A number outside its range counts as the end of it, and an estimate stays inside. The same ranges as in content/facts.yaml.
 */
export const GEOMETRY_RANGES: Record<string, [number, number]> = {
  stack_mm: [450, 720],
  reach_mm: [330, 535],
  head_tube_mm: [80, 260],
  head_angle_deg: [62, 76],
  seat_angle_deg: [68, 79],
  seat_tube_mm: [330, 640],
  chainstay_mm: [390, 520],
  wheelbase_mm: [900, 1400],
  bb_drop_mm: [0, 90],
};
/** the same for the effective top tube, which follows from a table (`topTube`) */
const TOP_TUBE_RANGE: [number, number] = [480, 700];
const WHEELS = [559, 584, 622];

/**
 * The standard bike of each kind: what is drawn of a bike without geometry facts, and where an estimate starts. Drawing data: typical proportions, no
 * real model's. They are drawn on 622 wheels unless the bike's wheel size is known.
 */
const STANDARD: Record<BikeSpec['kind'], GeometryTable> = {
  road: { stack_mm: 565, reach_mm: 385, head_tube_mm: 150, head_angle_deg: 73, seat_angle_deg: 73.5, seat_tube_mm: 520, chainstay_mm: 412, wheelbase_mm: 993, bb_drop_mm: 68 },
  city: { stack_mm: 620, reach_mm: 390, head_tube_mm: 160, head_angle_deg: 70.5, seat_angle_deg: 73, seat_tube_mm: 500, chainstay_mm: 455, wheelbase_mm: 1090, bb_drop_mm: 65 },
  mountain: suspendedTable('mountain'),
};

/**
 * The standard bike of each kind with a suspension fork, for a fork with this much travel (mm; `usual` when it is not known). The travel is
 * the length of stanchion in sight, so the fork is that much longer or shorter than the library's at rest; from the usual travel on, the head
 * angle gets flatter and the head tube shorter with it, as on real bikes, which keeps the bar from climbing by all of it. Stack and wheelbase
 * follow from the fork. Drawing data, as STANDARD.
 */
function suspendedTable(kind: BikeSpec['kind'], travel?: number): GeometryTable {
  const { usual, angle, tube, ...rest } = {
    road: { usual: 40, angle: 72, tube: 100, reach_mm: 385, chainstay_mm: 425, bb_drop_mm: 68, seat_angle_deg: 73.5, seat_tube_mm: 520 },
    city: { usual: 60, angle: 70.5, tube: 135, reach_mm: 390, chainstay_mm: 455, bb_drop_mm: 65, seat_angle_deg: 73, seat_tube_mm: 500 },
    mountain: { usual: 100, angle: 68.5, tube: 110, reach_mm: 430, chainstay_mm: 440, bb_drop_mm: 45, seat_angle_deg: 74, seat_tube_mm: 440 },
  }[kind];
  const { reach_mm, chainstay_mm, bb_drop_mm } = rest;
  const slide = Math.max(-M.fork.slideIn * 500, Math.min(M.fork.slideOut * 500, (travel ?? usual) - M.fork.stanchion.visible * 500));
  const longer = slide + M.fork.stanchion.visible * 500 - usual;
  const head_angle_deg = angle - longer * 0.05;
  const head_tube_mm = Math.max(GEOMETRY_RANGES.head_tube_mm[0], tube - longer * 0.3);
  const [c, s] = [Math.cos(head_angle_deg * DEG), Math.sin(head_angle_deg * DEG)];
  const length = M.fork.length * 500 + slide;
  const offset = M.fork.offset * 500;
  return {
    ...rest, head_angle_deg, head_tube_mm,
    stack_mm: bb_drop_mm + length * s - offset * c + head_tube_mm * s,
    wheelbase_mm: Math.sqrt(chainstay_mm ** 2 - bb_drop_mm ** 2) + reach_mm + head_tube_mm * c + length * c + offset * s,
  };
}

/** The geometry numbers that are known, those out of their range at its end; `inRange` false: there was one, or one that is no number. */
function knownNumbers(facts: Record<string, unknown>): { numbers: Partial<GeometryTable>; top: number | undefined; inRange: boolean } {
  const t: Record<string, number> = {};
  let inRange = true;
  for (const [k, [lo, hi]] of Object.entries({ ...GEOMETRY_RANGES, top_tube_mm: TOP_TUBE_RANGE })) {
    const v = facts[`geometry.${k}`];
    if (!known(v)) continue;
    const x = Number(v);
    if (!(x >= lo && x <= hi)) inRange = false;
    if (Number.isFinite(x)) t[k] = Math.max(lo, Math.min(hi, x));
  }
  const { top_tube_mm: top, ...numbers } = t;
  return { numbers, top, inRange };
}

/** The effective (level) top tube of a table. */
const topTube = (t: GeometryTable) => t.reach_mm + t.stack_mm / Math.tan(t.seat_angle_deg * DEG);

type FramePoints = Pick<BikeSpec, 'rx' | 'huby' | 'rt' | 'FX' | 'bby' | 'ST' | 'HT' | 'HB' | 'DT'>;

/** The frame's points from a table, for a tyre of radius `rt` standing on the ground. */
function framePoints(t: GeometryTable, rt: number): FramePoints {
  const u = (mm: number) => mm / 500;
  const ha = t.head_angle_deg * DEG;
  const sa = t.seat_angle_deg * DEG;
  const huby = GROUND + rt;
  const bby = huby - u(t.bb_drop_mm);
  const rx = -Math.sqrt(u(t.chainstay_mm) ** 2 - (huby - bby) ** 2);
  const HT: V2 = [u(t.reach_mm), bby + u(t.stack_mm)];
  const down = (l: number): V2 => [HT[0] + l * Math.cos(ha), HT[1] - l * Math.sin(ha)];
  const hl = u(t.head_tube_mm);
  return {
    rx, huby, rt, bby, HT,
    FX: rx + u(t.wheelbase_mm),
    HB: down(hl),
    DT: down(hl - 0.05),
    ST: [-u(t.seat_tube_mm) * Math.cos(sa), bby + u(t.seat_tube_mm) * Math.sin(sa)],
  };
}

/**
 * The suspension fork in a frame: its lower half slides until the axle is at the wheel's height, also beyond its reach (`slideRoom`).
 * Its offset is the part's own, so the front axle may end up a little off the table's wheelbase.
 */
function hang(P: FramePoints): { P: FramePoints; slide: number } {
  const { d } = steerAxis(P);
  const length = (P.HB[1] - P.huby - d[0] * M.fork.offset) / d[1];
  return { P: { ...P, FX: P.HB[0] - d[0] * length + d[1] * M.fork.offset }, slide: length - M.fork.length };
}

/** How far a slide is from both ends of the fork's reach; below 0: out of it. */
const slideRoom = (slide: number): number[] => [slide + M.fork.slideIn, M.fork.slideOut - slide];

/** `hang`, or null when the fork does not reach. */
function suspend(P: FramePoints): { P: FramePoints; slide: number } | null {
  const fork = hang(P);
  return slideRoom(fork.slide).every((r) => r >= -1e-9) ? fork : null;
}

/**
 * Whether a table's values belong together: the fork it implies is one that exists (offset 25 to 70 mm; crown at most
 * 230 mm above the tyre), and the tyres clear the frame, the crown and the battery (drawn or not). Each number is the
 * room left in one of these; the values fit when none is below 0.
 */
function room(P: FramePoints): number[] {
  const { d } = steerAxis(P);
  const front: V2 = [P.FX, P.huby];
  const w: V2 = [P.FX - P.HB[0], P.huby - P.HB[1]];
  const offset = w[0] * d[1] - w[1] * d[0];
  const crown: V2 = [P.HB[0] - d[0] * 0.04, P.HB[1] - d[1] * 0.04];
  const gap = Math.hypot(front[0] - crown[0], front[1] - crown[1]) - 0.022 - P.rt;
  return [
    offset - 0.05, 0.14 - offset, gap - 0.01, 0.46 - gap,
    distSeg(front, [0, P.bby], P.DT) - TUBE.down - P.rt - 0.01,
    distSeg(front, ...batteryLine(P)) - 0.05 - P.rt - 0.005,
    distSeg([P.rx, P.huby], [0, P.bby], P.ST) - TUBE.seat - P.rt - 0.01,
  ];
}
/**
 * The same for any real bike, whatever its tyres, tubes and battery: only what the numbers say about the fork and the bare
 * rim (its radius `rim`). The fork's axle is 0 to 100 mm in front of the steering axis and at most 650 mm below the head
 * tube (usual: 40 to 60, and 370 to 610); the rim is clear of the head tube and of the bottom bracket. Nothing about the
 * tubes between them: real ones are bent around the wheels.
 */
function realRoom(P: FramePoints, rim: number): number[] {
  const { d } = steerAxis(P);
  const w: V2 = [P.FX - P.HB[0], P.huby - P.HB[1]];
  const offset = w[0] * d[1] - w[1] * d[0];
  const length = -(w[0] * d[0] + w[1] * d[1]);
  return [offset, 0.2 - offset, 1.3 - length, Math.hypot(w[0], w[1]) - rim, Math.hypot(P.FX, P.huby - P.bby) - rim];
}
const fits = (P: FramePoints) => room(P).every((r) => r >= 0);

/**
 * A frame by the sizes of its parts: seven numbers of the table and the fork's length and offset (mm). Stack and wheelbase
 * follow from them. In these terms a change stays where it belongs: a flatter head angle moves the front wheel forward,
 * with the same fork.
 */
const PARTS = ['chainstay_mm', 'bb_drop_mm', 'reach_mm', 'head_tube_mm', 'head_angle_deg', 'seat_angle_deg', 'seat_tube_mm'] as const;
/** How readily each gives way in an estimate, then the fork's length and offset: roughly how much real frames differ in it. Drawing data. */
const GIVE = [12, 8, 20, 25, 1.5, 1, 30, 15, 4];
/** The same for the numbers that follow from the parts, where they are known but have to give way. */
const GIVE_FOLLOWING = { stack_mm: 25, wheelbase_mm: 25, top_tube_mm: 20 };
/**
 * A known number that has to give way does so this much less readily than one that is not known. The first value keeps the
 * drawing from jumping where a slider leaves the numbers that fit (at 0.1 everything shifts at once); the smaller it is, the
 * more often the search finds nothing for numbers far apart, and then the second one is used.
 */
const KNOWN = [0.02, 0.1];
/** How far (mm) the effective top tube may be from what the table's other numbers make of it: tables round and measure differently. */
const TOP_TUBE_OFF = 30;
/**
 * How far a known number may be drawn from what it says and still count as drawn (mm, and degrees for an angle). Published
 * tables are rounded, and real forks and tyres differ from the drawn ones: they ask for up to 5 mm. A few pixels on a phone.
 */
const NEARLY = { mm: 10, deg: 1 };

function toParts(t: GeometryTable): number[] {
  const [c, s] = [Math.cos(t.head_angle_deg * DEG), Math.sin(t.head_angle_deg * DEG)];
  // from the head tube's bottom to the front axle: forward, and down
  const x = t.wheelbase_mm - Math.sqrt(t.chainstay_mm ** 2 - t.bb_drop_mm ** 2) - t.reach_mm - t.head_tube_mm * c;
  const y = t.stack_mm - t.bb_drop_mm - t.head_tube_mm * s;
  return [...PARTS.map((k) => t[k]), x * c + y * s, x * s - y * c];
}

function fromParts(x: number[]): GeometryTable {
  const [chainstay_mm, bb_drop_mm, reach_mm, head_tube_mm, head_angle_deg, seat_angle_deg, seat_tube_mm, length, offset] = x;
  const [c, s] = [Math.cos(head_angle_deg * DEG), Math.sin(head_angle_deg * DEG)];
  return {
    chainstay_mm, bb_drop_mm, reach_mm, head_tube_mm, head_angle_deg, seat_angle_deg, seat_tube_mm,
    stack_mm: bb_drop_mm + (length + head_tube_mm) * s - offset * c,
    wheelbase_mm: Math.sqrt(chainstay_mm ** 2 - bb_drop_mm ** 2) + reach_mm + (head_tube_mm + length) * c + offset * s,
  };
}

/**
 * The table nearest to the standard one that has the known numbers as they are, stays in the ranges and fits together;
 * null when there is none. `susp`: with the library's suspension fork. `loose` (0: not at all): the known numbers may give way too, this
 * readily (`KNOWN`). `limits`: the
 * limits it keeps to (`room`, `realRoom`).
 */
function estimate(numbers: Partial<GeometryTable>, top: number | undefined, standard: GeometryTable, rt: number, susp: boolean, loose = 0, limits = room): GeometryTable | null {
  const from = toParts(standard);
  const give = GIVE.slice();
  // the suspension fork is a part with one offset: an estimate leaves it (nearly) alone
  if (susp) give[8] = 1;
  PARTS.forEach((k, i) => {
    const v = numbers[k];
    if (v === undefined) return;
    from[i] = v;
    give[i] *= loose;
  });
  // the top tube follows when the numbers it is made of are all known; bikeSpec then checks it as in a complete table
  const topFree = top !== undefined && [numbers.reach_mm, numbers.stack_mm, numbers.seat_angle_deg].includes(undefined);
  const free = (Object.keys(GEOMETRY_RANGES) as Array<keyof GeometryTable>).filter((k) => loose || numbers[k] === undefined);
  // what follows from the parts and is known: a condition; loose: one with a number of its own for how far it is missed
  const follows: Array<[(t: GeometryTable) => number, number, number]> = [];
  if (numbers.stack_mm !== undefined) follows.push([(t) => t.stack_mm, numbers.stack_mm, GIVE_FOLLOWING.stack_mm]);
  if (numbers.wheelbase_mm !== undefined) follows.push([(t) => t.wheelbase_mm, numbers.wheelbase_mm, GIVE_FOLLOWING.wheelbase_mm]);
  if (topFree) follows.push([topTube, top!, GIVE_FOLLOWING.top_tube_mm]);
  const missed = from.length;
  if (loose) for (const [, , g] of follows) {
    from.push(0);
    give.push(g * loose);
  }
  const x = nearest(from, give, (p) => {
    const t = fromParts(p);
    const equal = follows.map(([of, v], i) => of(t) - v - (loose ? p[missed + i] : 0));
    // half a mm to spare: the result is checked again, with rounding
    const P = framePoints(t, rt);
    const fork = susp ? hang(P) : null;
    const atLeast = [...limits(P), ...(fork ? [...room(fork.P), ...slideRoom(fork.slide)] : [])].map((r) => r * 500 - 0.5);
    for (const k of free) atLeast.push(t[k] - GEOMETRY_RANGES[k][0], GEOMETRY_RANGES[k][1] - t[k]);
    if (top === undefined) atLeast.push(topTube(t) - TOP_TUBE_RANGE[0], TOP_TUBE_RANGE[1] - topTube(t));
    else if (loose && !topFree) atLeast.push(TOP_TUBE_OFF - 0.5 - (topTube(t) - top), TOP_TUBE_OFF - 0.5 + (topTube(t) - top));
    return { equal, atLeast };
  });
  return x && { ...fromParts(x), ...(loose ? {} : numbers) };
}

/** The closest bike when the known numbers cannot be one: each gives way as little as it can. */
function closest(numbers: Partial<GeometryTable>, top: number | undefined, standard: GeometryTable, rt: number, susp: boolean, limits = room): GeometryTable | null {
  for (const loose of KNOWN) {
    const t = estimate(numbers, top, standard, rt, susp, loose, limits);
    if (t) return t;
  }
  return null;
}

/**
 * Dimensions from the bike's facts. Unknown facts give a generic city bike with a rear
 * derailleur and 8 sprockets, the most common case in the target market.
 *
 * Rules (facts -> drawing):
 * - Drivetrain sizes are real, in mm: sprocket spacing 5 (up to 7 speeds), 4.8, 4.35, 3.95, 3.74,
 *   3.5, 3.3 (8 to 13); chain outer width 7.3 (up to 8 speeds), 6.6, 5.9, 5.5, 5.3 (12 and 13);
 *   sprocket thickness 1.8 (less where it would touch the chain on the next sprocket). They are
 *   drawing values, never shown as a part's compatibility. The dropouts sit 12 mm (0.0245 units)
 *   outside the smallest sprocket's middle. The sprockets are `cassetteFor` (see there).
 * - bike.category: road_gravel -> road frame; mtb -> mountain frame; anything else -> city frame with a kickstand.
 *   Cargo bikes are drawn as city bikes. Unknown -> a drop bar makes it a road frame, a riser bar or full suspension a
 *   mountain frame; else a city frame (a suspension fork alone says nothing: trekking bikes have them too).
 * - frame.suspension: front or full -> the library's suspension fork; unknown -> only when the bike is known to be a
 *   mountain bike; rigid -> never. There is no rear suspension.
 * - bike.handlebar (drop, flat, riser) picks the bar; unknown -> drop on road bikes, riser on
 *   mountain bikes, flat otherwise.
 * - Library parts (mounts.ts) keep their real size on every bike; only their position follows the geometry: the crank on the
 *   bottom bracket (one chain line for all bikes, the crank's), the collar on the seat tube's top, the saddle on the
 *   seat tube's axis, the stem's foot on the head tube's top turned to the head angle. A riser bar is the flat bar on
 *   20 mm of spacers. The bars are the library's 784 mm wide.
 * - Barrel adjusters (barrel.ts), on every bike with a rear derailleur, from
 *   the bar this spec ends up with: one at the derailleur, always; one at the front: on flat and
 *   riser bars on the right trigger shifter, on drop bars (combined brake and shift levers, which
 *   have none) in the cable housing just behind the bar. Both are always drawn. The fact
 *   drive.barrel_adjuster picks the one content's `barrel_adjuster` means (marked, turned, framed):
 *   derailleur -> the derailleur's; shifter or inline -> the front one (on flat bars an adjuster on
 *   the cable is shown at the shifter). Unknown -> both are marked, and the one turned and framed
 *   is the old guess: the derailleur's on drop bars, the shifter's otherwise. The pick is not part
 *   of BikeSpec: the stage reads the fact on every card (`barrelPick`), so an answer does not rebuild the bike.
 * - drive.gear_type: hub_gear, gearbox, single_speed -> one sprocket; else a rear derailleur.
 *   drive.rear_speeds (5..13) sets the number of sprockets; unknown -> 8.
 * - bike.ebike -> motor and down-tube battery. bike.colour (#rrggbb) -> frame colour.
 * - Flat and riser bars carry the library's real brake levers, which are cable levers; with
 *   brakes.actuation hydraulic they keep the generated stand-in levers. Every other brake (coaster
 *   brakes too) gets the real ones. Every flat and riser bar with gears (hub and gearbox too)
 *   carries the library's real trigger shifter; single speed bikes have none.
 * - brakes.kind: disc -> a disc and a caliper at each wheel, with their mounts on frame and fork; unknown -> only on a
 *   mountain bike; any other -> nothing at the wheels. brakes.actuation hydraulic -> calipers without the cable's arm.
 * - geometry.*: every known number is drawn as it is, and the rest is estimated: the kind's STANDARD table, changed as little
 *   as the known numbers ask for (`estimate`). Numbers that cannot be one bike (`fits`, the ranges, the effective top tube)
 *   give way as little as they can: the closest bike that can be drawn. The wheel size always counts: it changes the wheels and the ground, not the frame.
 *   Nothing of an estimate is stored or shown as a number: the same facts always give the same bike.
 * - The suspension fork's length: frame.fork_travel_mm shapes the standard bike (suspendedTable), else the fork has
 *   the usual travel of the bike's kind; known geometry numbers may slide it from there (and give way where it cannot reach).
 */
export function bikeSpec(facts: Record<string, unknown>): BikeSpec {
  const cat = facts['bike.category'];
  const hb = facts['bike.handlebar'];
  const suspension = facts['frame.suspension'];
  const kind: BikeSpec['kind'] = cat === 'road_gravel' ? 'road' : cat === 'mtb' ? 'mountain' : known(cat) ? 'city'
    : hb === 'drop' ? 'road' : hb === 'riser' || suspension === 'full' ? 'mountain' : 'city';
  const road = kind === 'road';
  const mtb = kind === 'mountain';
  const gt = facts['drive.gear_type'];
  const gears: BikeSpec['gears'] = gt === 'hub_gear' ? 'hub' : gt === 'single_speed' ? 'single' : gt === 'gearbox' ? 'gearbox' : 'derailleur';
  const speedsFact = Number(facts['drive.rear_speeds']);
  const speeds = gears !== 'derailleur' ? 1 : known(facts['drive.rear_speeds']) && speedsFact >= 5 && speedsFact <= 13 ? Math.round(speedsFact) : 8;
  const ebike = facts['bike.ebike'];
  const bar: BikeSpec['bar'] = hb === 'drop' || hb === 'flat' || hb === 'riser' ? hb : road ? 'drop' : mtb ? 'riser' : 'flat';
  const colourFact = facts['bike.colour'];
  const colour = typeof colourFact === 'string' && /^#[0-9a-f]{6}$/i.test(colourFact) ? colourFact.toLowerCase() : null;
  const cassette = cassetteFor(kind, speeds, facts['drive.cassette_model']);
  const n = cassette.length;
  // Sprocket spacing, chain width and sprocket thickness are the real ones (drawing values, see
  // the comment above bikeSpec), on a realistic chain line: the cassette's middle lines up with
  // the chainring. The close-up views make up for the small spacing.
  const spMm = n <= 7 ? 5 : n === 8 ? 4.8 : n === 9 ? 4.35 : n === 10 ? 3.95 : n === 11 ? 3.74 : n === 12 ? 3.5 : 3.3;
  const sp = n > 1 ? spMm / 500 : 0.03;
  const chainMm = speeds <= 8 ? 7.3 : speeds === 9 ? 6.6 : speeds === 10 ? 5.9 : speeds === 11 ? 5.5 : 5.3;
  // 1.8 mm thick, thinner only where the chain would not fit beside the next sprocket
  const sprT = (n > 1 ? Math.min(1.8, 2 * (spMm - chainMm / 2) - 0.1) : 1.8) / 500;
  // one chain line for every bike: the library crank's (its spider face plus half the chainring)
  const chainline = M.crank.ringFaceZ + RING_T / 2;
  const zs = cassette.map((_, i) => (n > 1 ? chainline + ((n - 1) / 2 - i) * sp : chainline));
  // the tyre's radius: 28 mm wide on road bikes, 58 on mountain bikes (wider ones do not clear the seat tube of common tables), 45 otherwise
  const tt = road ? 0.028 : mtb ? 0.058 : 0.045;

  // ---- geometry: the known numbers and an estimate of the rest, or the standard table
  const bsd = Number(facts['geometry.wheel_bsd_mm']);
  const rt = (WHEELS.includes(bsd) ? bsd : 622) / 1000 + 2 * tt;
  const susp = suspension === 'front' || suspension === 'full' || (cat === 'mtb' && suspension !== 'rigid');
  const travel = Number(facts['frame.fork_travel_mm']);
  const standard = susp ? suspendedTable(kind, travel >= 60 && travel <= 220 ? travel : undefined) : STANDARD[kind];
  const { numbers, top, inRange } = knownNumbers(facts);
  const count = Object.keys(numbers).length;
  const own = !inRange ? null
    : count === Object.keys(GEOMETRY_RANGES).length ? numbers as GeometryTable
      : count || top !== undefined ? estimate(numbers, top, standard, rt, susp) : standard;
  const ownPoints = own && framePoints(own, rt);
  // the effective top tube follows from the others; one that is far off says the table mixes two bikes
  const topFits = own && (top === undefined || Math.abs(topTube(own) - top) < TOP_TUBE_OFF);
  const ownFork = susp && ownPoints ? suspend(ownPoints) : null;
  const usable = ownPoints && topFits && fits(ownPoints) && (!susp || (ownFork && fits(ownFork.P)));
  const drawn = usable ? own : closest(numbers, top, standard, rt, susp) ?? standard;
  const ha = drawn.head_angle_deg * DEG;
  const base = framePoints(drawn, rt);
  const fork = susp ? suspend(base) : null;
  const P = fork?.P ?? base;
  const nearly = (t: GeometryTable) => (Object.keys(numbers) as Array<keyof GeometryTable>).every((k) => Math.abs(t[k] - numbers[k]!) <= (k.endsWith('_deg') ? NEARLY.deg : NEARLY.mm))
    && (top === undefined || Math.abs(topTube(t) - top) < TOP_TUBE_OFF);
  /** whether a real bike could have these numbers (`realRoom`; the smallest rim when the wheels are not known) */
  const possible = () => {
    const rim = (WHEELS.includes(bsd) ? bsd : WHEELS[0]) / 1000;
    const t = closest(numbers, top, standard, rt, false, (Q) => realRoom(Q, rim));
    return !!t && nearly(t);
  };
  const fit: Fit = !inRange ? 'contradiction'
    : usable || nearly({ ...drawn, wheelbase_mm: (P.FX - P.rx) * 500 }) ? 'typed'
      : possible() ? 'closest' : 'contradiction';
  const { bby, ST, HT } = P;
  // Seat post continues the seat tube: the library collar sits on its top, the post comes out as far as the library's
  // (122 mm from the collar to the saddle's clamp; 20 mm more on a road bike) and the saddle's clamp (the library saddle,
  // level, at its real size) sits on the end. The saddle follows the seat tube's position, not its angle.
  const sl = Math.hypot(ST[0], ST[1] - bby) || 1;
  const seatD: V2 = [ST[0] / sl, (ST[1] - bby) / sl];
  const exposed = -M.seat.collarTop + M.seat.headT + (road ? 0.04 : 0);
  const saddleH: V2 = [ST[0] + seatD[0] * exposed, ST[1] + seatD[1] * exposed];
  const saddleRest: V2 = [saddleH[0] + M.saddle.rest[0] - M.saddle.head[0], saddleH[1] + M.saddle.rest[1] - M.saddle.head[1]];

  // Stem, bar and grips are the library's, as one piece on the steering axis (cockpitXf). A riser bar is the same bar on
  // 20 mm of spacers under the stem (a rule of this drawing, not a fact about risers). Drop bars have a stem of their own.
  const spacer = bar === 'riser' ? 0.04 : 0;
  const xf = cockpitXf(HT, ha, spacer, bar === 'drop');
  const bx = barXf(xf);
  const C: V2 = xfPt(xf, bar === 'drop' ? M.drop.clamp : M.stem.clamp);
  // right shifter: the hood of a drop bar, or a spot just below a flat or riser bar by the real trigger shifter
  const shift = xfPt(bx, M.shifter.at);
  const S: V3 = bar === 'drop' ? [...xfPt(xf, M.drop.hood), M.drop.hood[2]] : [shift[0], shift[1] - 0.05, M.shifter.z];
  const barTop: V2 = bar === 'drop' ? xfPt(xf, M.drop.top) : gripTop(bx);
  const chainW = chainMm / 500;
  return {
    kind, bar, gears, colour,
    fit,
    forkKind: fork ? 'susp' : 'rigid',
    forkSlide: fork?.slide ?? 0,
    forkXf: steerXf(M.fork.seat, P.HB, ha),
    disc: facts['brakes.kind'] === 'disc' || (mtb && !known(facts['brakes.kind'])),
    hydraulic: facts['brakes.actuation'] === 'hydraulic',
    motor: ebike === true || ebike === 'true',
    kickstand: kind === 'city',
    ...P,
    cassette,
    chainring: road ? 50 : mtb ? 32 : 44,
    tt,
    n, sp, sprT, zs,
    rs: cassette.map(rOf),
    rc: rOf(road ? 50 : mtb ? 32 : 44),
    chainW,
    chainline,
    zDrop: zs[0] + 0.0245,
    seatD, saddleH, saddleRest,
    xf, barXf: bx, spacer,
    C, S, barTop,
  };
}

/** Distance from point p to segment ab, in the side plane. */
export function distSeg(p: V2, a: V2, b: V2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** The battery on the down tube of an e-bike, as a segment (radius 0.05). */
export function batteryLine(B: Pick<BikeSpec, 'DT' | 'bby'>): [V2, V2] {
  return [[B.DT[0] - 0.12, B.DT[1] - 0.06], [0.12, B.bby + 0.15]];
}

/**
 * The top tube's axis, from the seat tube to the head tube. It joins the seat tube below its top, which stays free for the
 * seat clamp, and the head tube below its top, so its upper edge ends level with it.
 */
export function topTubeLine(B: Pick<BikeSpec, 'ST' | 'HT' | 'HB' | 'seatD'>): [V2, V2] {
  const { d } = steerAxis(B);
  return [[B.ST[0] - B.seatD[0] * 0.125, B.ST[1] - B.seatD[1] * 0.125], [B.HT[0] - d[0] * 0.045, B.HT[1] - d[1] * 0.045]];
}

/**
 * A rear stay's centre line on one side (sd = 1 drive side, -1 the other), as points for a tube, from its front end to the
 * dropout (SOCKET from the axle). Chainstays start inside the bottom bracket, seat stays
 * inside the seat tube where the top tube meets it; both bend out just before the tyre's edge (the chainstay inside the
 * chainring). Then both run straight, and the last 0.15 units before the axle at the dropout's z, so they stay outside the sprockets.
 */
export function stayPts(B: BikeSpec, which: 'chain' | 'seat', sd: 1 | -1): V3[] {
  const { rx, huby, bby, zDrop } = B;
  const lerp = (p: V3, q: V3, t: number): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  // the point `far` from the axle towards `from`, at the dropout's z
  const end = (from: V3, far: number): V3 => {
    const d = Math.hypot(from[0] - rx, from[1] - huby) || 1;
    return [rx + ((from[0] - rx) / d) * far, huby + ((from[1] - huby) / d) * far, sd * zDrop];
  };
  if (which === 'seat') {
    const [join] = topTubeLine(B);
    const A: V3 = [join[0], join[1], sd * 0.022];
    // out beside the tyre just before its edge
    const far = Math.hypot(A[0] - rx, A[1] - huby);
    const t = 1 - Math.min(0.9, (B.rt + 0.012) / far);
    const K: V3 = [A[0] + (rx - A[0]) * t, A[1] + (huby - A[1]) * t, sd * Math.max(0.06, B.tt + 0.028)];
    const E = end(A, 0.15);
    return [A, K, lerp(K, E, 0.15), lerp(K, E, 0.85), E, end(A, SOCKET)];
  }
  // out beside the tyre just before its edge, but not inside the bottom bracket
  const l = Math.hypot(rx, huby - bby);
  const t = Math.max(0.06, l - B.rt - 0.012) / l;
  const zk = Math.max(0.07, B.tt + 0.024);
  const A: V3 = [0, bby, sd * 0.05];
  const K: V3 = [rx * t, bby + (huby - bby) * t, sd * zk];
  const E = end(K, 0.15);
  return [A, lerp(A, K, 0.8), K, lerp(K, E, 0.15), lerp(K, E, 0.85), E, end(K, SOCKET)];
}

/** z of a chainstay at x (between the bottom bracket and the axle), on one side. */
export function stayZ(B: BikeSpec, x: number, sd: 1 | -1): number {
  const p = stayPts(B, 'chain', sd);
  for (let i = 1; i < p.length; i++) {
    if (x >= p[i][0]) return p[i - 1][2] + (p[i][2] - p[i - 1][2]) * ((x - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1));
  }
  return p[p.length - 1][2];
}
