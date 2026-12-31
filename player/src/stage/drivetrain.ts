// The drivetrain: chainring, cranks and sprockets (meshes with real teeth), the chain (links, path and
// layout), and rAt (sprocket radius between sprockets). Tooth counts, sprocket and chain sizes are
// drawing data, not facts about any part (CLAUDE.md, safety values).
// Session area: C (drivetrain).

import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildPath } from './chain.js';
import { chainringGeo, once, sprocketGeo } from './geo.js';
import { libGeo } from './library.js';
import { MOUNTS as M } from './mounts.js';
import { chordLength, layPins, newPins, pitchAngle } from './pins.js';
import { HP, PITCH, RING_T, RP, TAU, type BikeSpec } from './spec.js';
import type { BikeModel } from './bike.js';

/** Sprocket radius at a z between the sprockets. */
export function rAt(B: BikeSpec, z: number): number {
  const { zs, rs, n } = B;
  if (z >= zs[0]) return rs[0];
  if (z <= zs[n - 1]) return rs[n - 1];
  for (let i = 0; i < n - 1; i++) {
    if (z <= zs[i] && z >= zs[i + 1]) return rs[i] + (rs[i + 1] - rs[i]) * ((zs[i] - z) / (zs[i] - zs[i + 1]));
  }
  return rs[0];
}

/** The sprocket the chain is on while the derailleur is at z: the nearest one. */
export function nearestSprocket(B: BikeSpec, z: number): number {
  let best = 0;
  for (let i = 1; i < B.n; i++) if (Math.abs(B.zs[i] - z) < Math.abs(B.zs[best] - z)) best = i;
  return best;
}

/** mm to scene units (1 unit = 0.5 m). */
const mm = (v: number) => v / 500;
/**
 * The turn (rad, about the bottom bracket) that puts the library crank's arms level at crank angle 0, the drive-side arm
 * forward: the arms, the spider with the chainring's tabs, and the pedals' axles are turned by it. The chainring's teeth
 * are not (they follow the chain, layChain). A function, so it is read after the module's imports are ready.
 */
function crankRest(): number {
  return -Math.atan2(M.crank.pedalDrive[1], M.crank.pedalDrive[0]);
}
/** A point (x, y) turned by `a` about the origin. */
const turn2 = (p: ArrayLike<number>, a: number): [number, number] => [Math.cos(a) * p[0] - Math.sin(a) * p[1], Math.sin(a) * p[0] + Math.cos(a) * p[1]];
/**
 * The chainring is bolted to the library crank's spider: 5 tabs on the 5 arms (the first on the first arm), on a circle
 * 4 mm inside the arms' ends. Its back face lies on the spider's outer face (spec.ts: chain line). One look for every
 * tooth count; the bolt circle is a drawing value, not a fact about any chainring.
 */
const TAB0 = M.crank.armAngles[0] + crankRest();
const BOLT_R = M.crank.spiderR - mm(4);
/** Links beyond the longest taut length that the chain may have: room for the sag (layChain rounds to the taut length). */
const SLACK_LINKS = 1;

/** Crankset (chainring, cranks) and the sprockets, which turn with the chain, not with the wheel. */
export function buildCrankset(m: BikeModel): void {
  const B = m.spec;
  const { bby, rx, huby, chainline: zc } = B;
  // Crankset: chainring, cranks and pedals turn together around the bottom bracket.
  m.crankset.position.set(0, bby, 0);
  m.bike.add(m.crankset);
  m.part('chainring', m.crankset);
  m.add('chainring', once(`chainring-${B.chainring}`, () => chainringGeo(B.chainring, RING_T, 5, BOLT_R, TAB0)), [0, 0, zc], null, { flat: true });
  m.anchor('chainring', m.bike, [0, bby + B.rc + 0.01, zc]);
  m.part('crank', m.crankset);
  // The library's crank arms (the spider without its ring), turned level (crankRest), the spindle between them, and the
  // pedals: each pedal hangs on its arm's end, so setCrank turns it back by the crank's angle and it stays level; in its
  // hanger it is turned back about its axle by its measured tilt, so it lies flat.
  const rest = crankRest();
  m.add('crank', libGeo('crank_arms'), null, [0, 0, rest]);
  m.add('crank', new T.CylinderGeometry(0.02, 0.02, 0.178, 10), null, [HP, 0, 0]);
  const pedals = [['pedal_drive', M.crank.pedalDrive, M.crank.pedalTilt[0]], ['pedal_nondrive', M.crank.pedalNon, M.crank.pedalTilt[1]]] as const;
  for (const [lib, axle, tilt] of pedals) {
    const hang = new T.Group();
    hang.position.set(...turn2(axle, rest), 0);
    m.parts.get('crank')!.group.add(hang);
    m.pedals.push(hang);
    m.add('crank', libGeo(lib), [...turn2([-axle[0], -axle[1]], -tilt), 0], [0, 0, -tilt], { k: 0.5, parent: hang });
  }
  m.anchor('crank', m.crankset, [...turn2(M.crank.pedalDrive, rest), (M.crank.pedalDriveZ[0] + M.crank.pedalDriveZ[1]) / 2]);

  // Sprockets: one block on the freehub. The block turns with the chain (layChain sets its angle so
  // the tooth gaps sit under the pins), not with the wheel: a wheel spun by hand freewheels.
  m.cassetteG.position.set(rx, huby, 0);
  m.bike.add(m.cassetteG);
  const sprocketPart = (i: number) => (B.n === 1 ? 'cassette' : i === 0 ? 'smallest_sprocket' : i === B.n - 1 ? 'largest_sprocket' : 'cassette');
  for (const id of new Set(B.cassette.map((_, i) => sprocketPart(i)))) m.part(id, m.cassetteG);
  B.cassette.forEach((t, i) => m.add(sprocketPart(i), once(`sprocket-${t}-${B.sprT}`, () => sprocketGeo(t, B.sprT)), [0, 0, B.zs[i]], null, { k: 0.9, flat: true }));
  // the freehub body the sprockets sit on: part of the wheel, it turns with it
  const zEnd = B.zs[0] + B.sprT / 2;
  const zIn = B.zs[B.n - 1] - 0.012;
  m.add('rear_hub', new T.CylinderGeometry(0.0165, 0.0165, zEnd - zIn, 14), [0, 0, (zEnd + zIn) / 2], [HP, 0, 0], { k: 0.8 });
  const mid = Math.floor(B.n / 2);
  if (B.n > 1) {
    m.anchor('smallest_sprocket', m.bike, [rx, huby + B.rs[0] + 0.015, B.zs[0]]);
    m.anchor('largest_sprocket', m.bike, [rx, huby + B.rs[B.n - 1] + 0.015, B.zs[B.n - 1]]);
  }
  m.anchor('cassette', m.bike, [rx, huby + B.rs[mid] + 0.015, B.zs[mid]]);
}

/** A figure-eight link plate in the xy plane, one pitch long, as a flat shape; `holes`: with a hole at each pin. */
function plateShape(holes: boolean): T.Shape {
  const c = PITCH / 2;
  const rE = mm(3.95);
  const waist = mm(3.3);
  const pts: Array<[number, number]> = [];
  for (const d of [-100, -33, 33, 100]) pts.push([c + rE * Math.cos((d * Math.PI) / 180), rE * Math.sin((d * Math.PI) / 180)]);
  pts.push([0, waist]);
  for (const d of [80, 147, 213, 280]) pts.push([-c + rE * Math.cos((d * Math.PI) / 180), rE * Math.sin((d * Math.PI) / 180)]);
  pts.push([0, -waist]);
  const shape = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y)));
  if (holes) {
    for (const x of [-c, c]) {
      const h: T.Vector2[] = [];
      for (let i = 0; i < PIN_SIDES; i++) h.push(new T.Vector2(x + PIN_HOLE * Math.cos((i * TAU) / PIN_SIDES), PIN_HOLE * Math.sin((i * TAU) / PIN_SIDES)));
      shape.holes.push(new T.Path(h));
    }
  }
  return shape;
}

// Chain drawing values (not facts about any chain): the pin's size and how dark each part of a link is drawn.
const PIN_SIDES = 6;
const PIN_HOLE = mm(2.0);
const PIN_R = mm(2.7);
/**
 * Vertex shade (1 = full colour). The plate is bright round its pin holes and darker towards its rim, like a bevel; the pin
 * heads are dark discs on it; edge walls and the pins' sides are darker still. (The triangles between the two holes have
 * only hole vertices, so a dark ring round the holes would fill the middle of the plate with a dark slot.)
 */
const SHADE = { rim: 0.7, hole: 1, wall: 0.5, cap: 0.55, side: 0.38 };

/**
 * Vertex colours for one piece of a link. The links are one grey and every plate face points the same way, so shade is
 * what shows the shape: the face fades dark towards its rim, and the edge walls and the pins are dark. No extra draw
 * calls (the holes only cost triangles).
 */
function shadeLink(g: T.BufferGeometry, kind: 'plate' | 'round'): T.BufferGeometry {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = new Float32Array(pos.count * 3);
  const c = PITCH / 2;
  for (let i = 0; i < pos.count; i++) {
    const flat = Math.abs(nor.getZ(i)) > 0.5; // a face (or a cap) and not a wall
    let v: number;
    if (kind === 'plate') {
      const onHole = Math.min(Math.hypot(pos.getX(i) - c, pos.getY(i)), Math.hypot(pos.getX(i) + c, pos.getY(i))) < PIN_HOLE + 1e-6;
      v = !flat ? SHADE.wall : onHole ? SHADE.hole : SHADE.rim;
    } else v = flat ? SHADE.cap : SHADE.side;
    col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = v;
  }
  g.setAttribute('color', new T.BufferAttribute(col, 3));
  return g;
}

/** The two kinds of link, centred on the middle of the link, x along the chain, z across the bike. */
function linkGeometries(B: BikeSpec): { inner: T.BufferGeometry; outer: T.BufferGeometry } {
  const W = B.chainW;
  const head = mm(0.25);
  const gap = mm(0.1);
  const gi = B.sprT + mm(0.25); // between the inner plates: the sprocket's tooth runs here
  const t = Math.min(mm(0.9), (W / 2 - head - gi / 2 - gap) / 2);
  const plate = (z0: number, z1: number, holes: boolean) => {
    const g = new T.ExtrudeGeometry(plateShape(holes), { depth: z1 - z0, bevelEnabled: false, steps: 1 });
    g.translate(0, 0, z0);
    return shadeLink(g, 'plate');
  };
  const cyl = (r: number, len: number, sides: number, x: number, z: number) => {
    const g = new T.CylinderGeometry(r, r, len, sides).toNonIndexed();
    g.rotateX(HP);
    g.translate(x, 0, z);
    return shadeLink(g, 'round');
  };
  const xs = [-PITCH / 2, PITCH / 2];
  const zi = gi / 2;
  const zo = zi + t + gap;
  const inner = [plate(zi, zi + t, false), plate(-zi - t, -zi, false), ...xs.map((x) => cyl(mm(3.875), gi, 8, x, 0))];
  // the outer link's pins run through its plates' holes and stand out by a head's height on both sides
  const outer = [plate(zo, zo + t, true), plate(-zo - t, -zo, true), ...xs.map((x) => cyl(PIN_R, W, PIN_SIDES, x, 0))];
  const merge = (list: T.BufferGeometry[]) => {
    const parts = list.map((g) => {
      const n = g.index ? g.toNonIndexed() : g;
      n.deleteAttribute('uv');
      return n;
    });
    return mergeGeometries(parts)!;
  };
  return { inner: merge(inner), outer: merge(outer) };
}

/** The chain: the circles it runs around, the number of links, and the two instanced kinds of link. */
export function buildChain(m: BikeModel): void {
  const B = m.spec;
  const { bby, rx, huby, chainline: zc } = B;
  const mid = Math.floor(B.n / 2);
  const z0 = B.zs[B.n - 1];
  m.circ = B.gears === 'derailleur'
    ? [
      { x: 0, y: bby, z: zc, r: B.rc, s: 1 },
      { x: rx, y: huby, z: z0, r: B.rs[0], s: 1 },
      { x: rx, y: huby - 0.2, z: z0, r: RP, s: -1 },
      { x: rx, y: huby - 0.3, z: z0, r: RP, s: 1 },
    ]
    : [
      { x: 0, y: bby, z: zc, r: B.rc, s: 1 },
      { x: rx, y: huby, z: B.zs[0], r: B.rs[0], s: 1 },
    ];
  m.part('chain');
  // The chain has a fixed length on a derailleur bike (rd-fit.ts: big-big plus two links); the cage
  // takes up the rest. Room for two more links, in case the cage cannot (an extreme gap). Without a
  // derailleur, the taut length around chainring and sprocket plus a little sag.
  if (B.gears === 'derailleur' && m.der) {
    m.N = m.der.fit.links + 2;
  } else {
    buildPath(m.circ, m.path);
    m.N = Math.ceil(chordLength(m.path, PITCH) / PITCH + SLACK_LINKS);
  }
  m.pins = newPins(m.N);
  const { inner, outer } = linkGeometries(B);
  const chain = m.parts.get('chain')!;
  const mk = (geo: T.BufferGeometry, k: number) => {
    const mat = new T.MeshStandardMaterial({ color: 0x888888, roughness: 0.6, metalness: 0.15, transparent: true, flatShading: true, vertexColors: true });
    mat.userData.k = k;
    const mesh = new T.InstancedMesh(geo, mat, Math.ceil(m.N / 2));
    mesh.frustumCulled = false;
    mesh.userData.partId = 'chain';
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    chain.group.add(mesh);
    chain.mats.push(mat);
    return mesh;
  };
  m.chainInner = mk(inner, 0.72);
  m.chainOuter = mk(outer, 1);
  m.anchor('chain', m.bike, [-0.45, (bby + B.rc + huby + B.rs[mid]) / 2 + 0.03, zc]);
}

/** Puts the cage pulleys and the sprocket circle of the chain where the derailleur is. */
export function layoutCirc(m: BikeModel, z: number, gap: number) {
  const L = m.layout(z, gap);
  const c = m.circ;
  c[1].r = L.r;
  c[1].z = z;
  c[2].x = L.gx;
  c[2].y = L.gy;
  c[2].z = L.gz;
  c[3].x = L.lx;
  c[3].y = L.ly;
  c[3].z = L.lz;
  return L;
}

const tD = new T.Vector3();
const tN = new T.Vector3();
const tX = new T.Vector3();
const tM = new T.Matrix4();
const tS = new T.Vector3();
const tQ = new T.Quaternion();

/**
 * Lays the chain's pins along the path (which setDer has just built), turns the chainring with
 * the chain, and turns the sprocket block so the tooth gaps of the sprocket the chain is on sit
 * under the pins. Each link lies along the chord between its two pins and keeps its width across
 * the bike (no twist where the chain bends sideways).
 */
export function layChain(m: BikeModel): void {
  const B = m.spec;
  buildPath(m.circ, m.path);
  const theta = m.chainShift / B.rc;
  m.setCrank(theta);
  const pins = m.pins;
  // a derailleur bike's chain has its fixed length (more only if the cage cannot take it up); else as
  // many links as the taut chain needs here (the allowance for sag is in the rounding)
  const want = Math.round(chordLength(m.path, PITCH) / PITCH);
  const N = Math.min(m.N, m.der ? Math.max(m.der.fit.links, want) : Math.max(2, want));
  m.links = N;
  layPins(m.path, N, PITCH, theta, pitchAngle(B.rc, PITCH), pins);
  // Sprockets: the nearest sprocket's gaps are at the block's angle plus whole teeth. Which whole
  // number of teeth is taken from how far the chain has moved since the last frame, not from the
  // nearest angle: when the block turns more than half a tooth per frame, the nearest angle would
  // turn it backwards (and the sprockets with other tooth counts would shake).
  let k0 = -1;
  for (let k = 0; k < N && k0 < 0; k++) if (pins.wheel[k] === 1) k0 = k;
  if (k0 >= 0) {
    const near = nearestSprocket(B, m.derZ);
    const a = TAU / B.cassette[near];
    const phi = Math.atan2(pins.y[k0] - B.huby, pins.x[k0] - B.rx);
    const base = ((phi % a) + a) % a;
    // the block turns with the chain: chain travel / radius (chainShift < 0 pedalling forward turns it clockwise)
    const expected = m.cassetteSpin + (m.chainShift - m.cassetteShift) / B.rs[near];
    m.cassetteSpin = base + Math.round((expected - base) / a) * a;
    m.cassetteShift = m.chainShift;
    m.cassetteG.rotation.z = m.cassetteSpin;
  }
  let nIn = 0;
  let nOut = 0;
  for (let k = 0; k < N; k++) {
    const j = k + 1 === N ? 0 : k + 1;
    tX.set(pins.x[j] - pins.x[k], pins.y[j] - pins.y[k], pins.z[j] - pins.z[k]);
    const len = tX.length() || 1e-9;
    tX.divideScalar(len);
    tN.set(0, 0, 1).addScaledVector(tX, -tX.z).normalize();
    tD.crossVectors(tN, tX);
    tQ.setFromRotationMatrix(tM.makeBasis(tX, tD, tN));
    tS.set(len / PITCH, 1, 1);
    tM.compose(tD.set((pins.x[k] + pins.x[j]) / 2, (pins.y[k] + pins.y[j]) / 2, (pins.z[k] + pins.z[j]) / 2), tQ, tS);
    if ((k + pins.parity) & 1) m.chainOuter.setMatrixAt(nOut++, tM);
    else m.chainInner.setMatrixAt(nIn++, tM);
  }
  m.chainInner.count = nIn;
  m.chainOuter.count = nOut;
  m.chainInner.instanceMatrix.needsUpdate = true;
  m.chainOuter.instanceMatrix.needsUpdate = true;
}
