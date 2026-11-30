import * as THREE from 'three';
import { SPEC } from './design/spec.js';

// ------------------------------------------------------------------------------------------
// 2020 aluminium extrusion (20 x 20 mm, 6 mm slot, B-type T-slot, Ø4.2 centre bore)
// ------------------------------------------------------------------------------------------
const mm = 0.001;

function profile2020Shape() {
  // one side (top face, +Y), walked from the right corner to the left corner (CCW)
  const side = [
    [10, 10], [3.1, 10], [3.1, 8.2], [5.6, 8.2], [5.6, 6.4], [3.2, 4.2], [-3.2, 4.2], [-5.6, 6.4], [-5.6, 8.2], [-3.1, 8.2], [-3.1, 10],
  ];
  const pts = [];
  for (let k = 0; k < 4; k++) {
    for (const [x, y] of side) {
      // rotate by k * 90° (CCW): (x, y) -> (-y, x)
      let px = x, py = y;
      for (let r = 0; r < k; r++) [px, py] = [-py, px];
      pts.push(new THREE.Vector2(px * mm, py * mm));
    }
  }
  const shape = new THREE.Shape(pts);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 2.1 * mm, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  return shape;
}
const PROFILE_SHAPE = profile2020Shape();
const profileGeoCache = new Map();

export const aluMat = new THREE.MeshStandardMaterial({ color: 0xd4d8de, metalness: 0.9, roughness: 0.32 });
const endCapMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 });

/**
 * 2020 extrusion of `length` metres along `axis` ('x' | 'y' | 'z'), centred at origin.
 * Includes black end caps.
 */
export function profile2020(length, axis = 'x') {
  const key = length.toFixed(4);
  let geo = profileGeoCache.get(key);
  if (!geo) {
    geo = new THREE.ExtrudeGeometry(PROFILE_SHAPE, { depth: length, bevelEnabled: false, curveSegments: 10 });
    geo.translate(0, 0, -length / 2);
    geo.computeVertexNormals();
    profileGeoCache.set(key, geo);
  }
  const g = new THREE.Group();
  const m = new THREE.Mesh(geo, aluMat);
  m.castShadow = m.receiveShadow = true;
  g.add(m);
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.0205, 0.0205, 0.002), endCapMat);
    cap.position.z = s * (length / 2 + 0.001);
    g.add(cap);
  }
  if (axis === 'x') g.rotation.y = Math.PI / 2;
  else if (axis === 'y') g.rotation.x = Math.PI / 2;
  return g;
}

/** Die-cast 2020 corner bracket (L 20x20x20) with two M5 button heads. `rotY` orients it. */
export function cornerBracket() {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x9aa1aa, metalness: 0.8, roughness: 0.4 });
  const a = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.003, 0.02), mat);
  a.position.set(0.01, 0, 0.0015);
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.02, 0.02), mat);
  b.position.set(0.0015, 0.01, 0);
  g.add(a, b);
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.6 });
  for (const [x, y, rx, rz] of [[0.012, 0.002, 0, 0], [0.003, 0.012, 0, Math.PI / 2]]) {
    const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.002, 12), boltMat);
    bolt.position.set(x, y, 0);
    bolt.rotation.set(rx, 0, rz);
    g.add(bolt);
  }
  return g;
}

// ------------------------------------------------------------------------------------------
// 8.5" scooter hub motor (8.5 x 2 tyre, ~216 mm OD, 52 mm wide, Ø12 mm axle with flats)
// Split into the rotating part (tyre + motor shell) and the stationary axle (nut, washer, cable).
// ------------------------------------------------------------------------------------------
/** One-sided 16 cm hub motor (hoverboard type), metres. Values come from SPEC.hub (mm). */
export const HUB = {
  r: SPEC.hub.r / 1000,
  halfW: SPEC.hub.halfW / 1000,
  rimR: SPEC.hub.shellR / 1000,
  shellHalfW: SPEC.hub.shellHalfW / 1000,
  axleR: SPEC.hub.axleD / 2000,
  axleOut: SPEC.hub.axleOut / 1000,
  mass: SPEC.hub.mass,
};

const tyreMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.92 });
const shellMat = new THREE.MeshStandardMaterial({ color: 0x0b0b0b, roughness: 0.55, metalness: 0.3 });
const shellDarkMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.8 });
const boltMat = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.9, roughness: 0.3 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.95, roughness: 0.2 });

const hubAluMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.85, roughness: 0.35 });

/**
 * Rotating part of the one-sided hub motor (tyre + aluminium side covers + screws). Axle along local X.
 * `side` = +1 left / −1 right: the axle boss faces inboard (−side).
 */
export function hubMotorWheel(side = 1) {
  const { r, halfW, rimR, shellHalfW } = HUB;
  const g = new THREE.Group();
  // tyre: flat-ish scooter tread profile with rounded shoulders
  const prof = [];
  const shoulder = 0.014;
  prof.push(new THREE.Vector2(rimR - 0.002, -halfW * 0.85));
  for (let i = 0; i <= 8; i++) {
    const a = -Math.PI / 2 + (i / 8) * (Math.PI / 2);
    prof.push(new THREE.Vector2(r - shoulder + Math.cos(a) * shoulder, -halfW + shoulder + Math.sin(a) * shoulder));
  }
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    prof.push(new THREE.Vector2(r - shoulder + Math.cos(a) * shoulder, halfW - shoulder + Math.sin(a) * shoulder));
  }
  prof.push(new THREE.Vector2(rimR - 0.002, halfW * 0.85));
  const tyre = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), tyreMat);
  tyre.rotation.z = Math.PI / 2;
  tyre.castShadow = true;
  g.add(tyre);
  // tread grooves (slanted)
  const N = 36;
  const grooveGeo = new THREE.BoxGeometry(0.014, 0.0025, 0.003);
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    for (const s of [-1, 1]) {
      const b = new THREE.Mesh(grooveGeo, shellDarkMat);
      b.position.set(s * 0.01, Math.cos(a) * (r + 0.0003), Math.sin(a) * (r + 0.0003));
      b.rotation.x = a;
      b.rotation.y = s * 0.6;
      g.add(b);
    }
  }
  // motor body: aluminium drum + flat side covers, 6 screws, centre bearing boss
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, shellHalfW * 2, 48), hubAluMat);
  drum.rotation.z = Math.PI / 2;
  g.add(drum);
  for (const s of [-1, 1]) {
    const face = new THREE.Group();
    face.position.x = s * shellHalfW;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.97, 0.0025, 8, 48), hubAluMat);
    ring.rotation.y = Math.PI / 2;
    face.add(ring);
    const inboard = s === -side;
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(inboard ? 0.02 : 0.016, 0.024, 0.006, 24), hubAluMat);
    boss.rotation.z = Math.PI / 2;
    boss.position.x = s * 0.003;
    face.add(boss);
    if (inboard) {
      const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.0065, 20), shellDarkMat);
      seal.rotation.z = Math.PI / 2;
      seal.position.x = s * 0.0035;
      face.add(seal);
    }
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3 + Math.PI / 6;
      const bolt = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.002, 12), steelMat);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(s * 0.001, Math.cos(a) * rimR * 0.82, Math.sin(a) * rimR * 0.82);
      face.add(bolt);
    }
    g.add(face);
  }
  return g;
}
