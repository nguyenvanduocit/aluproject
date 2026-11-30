import * as THREE from 'three';
import { ALU_DENSITY, STEEL_DENSITY } from './spec.js';

// All geometry here is in millimetres. Callers scale the root group by 0.001.

export const MAT = {
  alu: new THREE.MeshStandardMaterial({ color: 0xc3c8cf, metalness: 0.85, roughness: 0.35 }),
  aluPlate: new THREE.MeshStandardMaterial({ color: 0xaab1ba, metalness: 0.8, roughness: 0.45 }),
  aluBlack: new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.6, roughness: 0.5 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd9dde2, metalness: 0.95, roughness: 0.25 }),
  zinc: new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 0.9, roughness: 0.35 }),
  blackOxide: new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.7, roughness: 0.4 }),
  rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.95 }),
  nylon: new THREE.MeshStandardMaterial({ color: 0xeee8d5, roughness: 0.7 }),
  nylocRing: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.6 }),
  pcb: new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.6 }),
  magnet: new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.9, roughness: 0.3 }),
  battery: new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.6 }),
  ctrl: new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.6 }),
  legTube: new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.7, roughness: 0.3 }),
  bearing: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.9, roughness: 0.3 }),
};

const shade = (m) => { m.castShadow = true; m.receiveShadow = true; return m; };

// ---------------------------------------------------------------- 2D helpers
export function roundedRect(w, d, r, cx = 0, cz = 0, seg = 6) {
  const pts = [];
  const corners = [[w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, Math.PI / 2], [-w / 2 + r, -d / 2 + r, Math.PI], [w / 2 - r, -d / 2 + r, 1.5 * Math.PI]];
  for (const [x, z, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      pts.push([cx + x + Math.cos(a) * r, cz + z + Math.sin(a) * r]);
    }
  }
  return pts;
}

export function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return Math.abs(a) / 2;
}

/**
 * Plate definition → mass (kg).
 * def: { outline: [[u,v]...], holes: [{u,v,d}], cutouts?: [{u,v,w,h}] (rectangles), t, density? }
 */
export function plateMass(def) {
  const holes = def.holes.reduce((s, h) => s + (Math.PI * h.d * h.d) / 4, 0) + (def.cutouts ?? []).reduce((s, c) => s + c.w * c.h, 0);
  return (polygonArea(def.outline) - holes) * def.t * (def.density ?? ALU_DENSITY);
}

/**
 * Plate definition → mesh. Flat plates: u = X, v = Z, thickness grows +Y from y=0.
 * Vertical plates (def.plane === 'zy'): u = Z, v = Y, thickness grows −X from x=0.
 */
export function plateMesh(def, mat = MAT.aluPlate) {
  const flip = def.plane === 'zy' ? 1 : -1;
  const shape = new THREE.Shape(def.outline.map(([u, v]) => new THREE.Vector2(u, flip * v)));
  for (const h of def.holes) {
    const p = new THREE.Path();
    p.absarc(h.u, flip * h.v, h.d / 2, 0, Math.PI * 2, true);
    shape.holes.push(p);
  }
  for (const c of def.cutouts ?? []) {
    const p = new THREE.Path();
    const [u0, u1, v0, v1] = [c.u - c.w / 2, c.u + c.w / 2, flip * (c.v - c.h / 2), flip * (c.v + c.h / 2)];
    p.moveTo(u0, v0); p.lineTo(u0, v1); p.lineTo(u1, v1); p.lineTo(u1, v0); p.lineTo(u0, v0);
    shape.holes.push(p);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: def.t, bevelEnabled: false, curveSegments: 24 });
  if (def.plane === 'zy') geo.rotateY(-Math.PI / 2);
  else geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return shade(new THREE.Mesh(geo, mat));
}

// ---------------------------------------------------------------- hardware
// Every hardware object carries userData.bom = catalogue name so the BOM can be counted.
// Axis convention: screws point down −Y from the underside of the head at y = 0.

function tag(obj, bom, massKg) {
  obj.userData.bom = bom;
  obj.userData.massKg = massKg;
  obj.userData.hardware = true;
  return obj;
}

const cyl = (r1, r2, h, seg, mat) => shade(new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat));

/** ISO 4762 socket head cap screw. */
export function socketScrew(d, len) {
  const g = new THREE.Group();
  const head = cyl(d * 0.8, d * 0.8, d, 24, MAT.blackOxide);
  head.position.y = d / 2;
  const sock = cyl(d * 0.38, d * 0.38, 0.6, 6, MAT.rubber);
  sock.position.y = d + 0.05;
  const shank = cyl(d / 2, d / 2, len, 16, MAT.blackOxide);
  shank.position.y = -len / 2;
  g.add(head, sock, shank);
  return tag(g, `Vít lục giác chìm đầu trụ M${d}×${len} (ISO 4762)`, STEEL_DENSITY * Math.PI * (d / 2) ** 2 * (len + d * 1.5));
}

/** ISO 10642 countersunk screw — head top flush at y = 0, cone below. */
export function countersunkScrew(d, len) {
  const g = new THREE.Group();
  const head = cyl(d, d / 2, d * 0.6, 24, MAT.blackOxide);
  head.position.y = -d * 0.3;
  const shank = cyl(d / 2, d / 2, len - d * 0.6, 16, MAT.blackOxide);
  shank.position.y = -d * 0.6 - (len - d * 0.6) / 2;
  g.add(head, shank);
  return tag(g, `Vít đầu bằng (côn) M${d}×${len} (ISO 10642)`, STEEL_DENSITY * Math.PI * (d / 2) ** 2 * len);
}

/** ISO 7380 button head screw. */
export function buttonScrew(d, len) {
  const g = new THREE.Group();
  const head = shade(new THREE.Mesh(new THREE.SphereGeometry(d * 0.9, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), MAT.blackOxide));
  head.scale.y = 0.55;
  const shank = cyl(d / 2, d / 2, len, 16, MAT.blackOxide);
  shank.position.y = -len / 2;
  g.add(head, shank);
  return tag(g, `Vít đầu dù M${d}×${len} (ISO 7380)`, STEEL_DENSITY * Math.PI * (d / 2) ** 2 * (len + d));
}

/** ISO 4017 hex head bolt. */
export function hexBolt(d, len) {
  const g = new THREE.Group();
  const head = cyl(d * 0.92, d * 0.92, d * 0.65, 6, MAT.zinc);
  head.position.y = d * 0.325;
  const shank = cyl(d / 2, d / 2, len, 16, MAT.zinc);
  shank.position.y = -len / 2;
  g.add(head, shank);
  return tag(g, `Bu lông lục giác M${d}×${len} (ISO 4017)`, STEEL_DENSITY * Math.PI * (d / 2) ** 2 * (len + d));
}

/** Hex nut (ISO 4032), optionally nylon insert (ISO 10511). Sits on y = 0 going down. */
export function hexNut(d, nyloc = false) {
  const g = new THREE.Group();
  const h = d * 0.8;
  const nut = cyl(d * 0.92, d * 0.92, h, 6, MAT.zinc);
  nut.position.y = -h / 2;
  g.add(nut);
  if (nyloc) {
    const ring = cyl(d * 0.75, d * 0.75, d * 0.35, 20, MAT.nylocRing);
    ring.position.y = -h - d * 0.17;
    g.add(ring);
  }
  return tag(g, nyloc ? `Đai ốc khoá nylon M${d} (ISO 10511)` : `Đai ốc M${d} (ISO 4032)`, STEEL_DENSITY * d * d * h);
}

/** Washer (ISO 7089) or fender washer. Sits on y = 0 going down. */
export function washer(d, od = d * 2, t = d * 0.2, label = null) {
  const g = new THREE.Group();
  const w = shade(new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(d * 0.54, 0), new THREE.Vector2(od / 2, 0), new THREE.Vector2(od / 2, -t), new THREE.Vector2(d * 0.54, -t)], 28),
    MAT.zinc,
  ));
  g.add(w);
  return tag(g, label ?? `Long đen phẳng M${d} (ISO 7089)`, STEEL_DENSITY * Math.PI * ((od / 2) ** 2 - (d / 2) ** 2) * t);
}

/** Drop-in T-nut for 2020 slot 6. Top face at y = 0 (inside the slot, going down). */
export function tNut(d = 5) {
  const g = new THREE.Group();
  const body = shade(new THREE.Mesh(new THREE.BoxGeometry(10, 4, 10), MAT.zinc));
  body.position.y = -3;
  g.add(body);
  return tag(g, `Con trượt T-nut M${d} rãnh 6 (2020)`, 0.002);
}

/** 2020 die-cast corner bracket. Inner corner at origin, legs along +X and +Y, width along Z. */
export function cornerBracket2020() {
  const g = new THREE.Group();
  const a = shade(new THREE.Mesh(new THREE.BoxGeometry(20, 3, 20), MAT.alu));
  a.position.set(10, 1.5, 0);
  const b = shade(new THREE.Mesh(new THREE.BoxGeometry(3, 20, 20), MAT.alu));
  b.position.set(1.5, 10, 0);
  const rib = shade(new THREE.Mesh(new THREE.BoxGeometry(14, 2, 2), MAT.alu));
  rib.position.set(7, 7, 0);
  rib.rotation.z = -Math.PI / 4;
  g.add(a, b, rib);
  return tag(g, 'Ke góc nhôm đúc 2020', 0.012);
}

export function tube(od, id, len, mat, bom, massDensity = STEEL_DENSITY) {
  const g = new THREE.Group();
  const m = shade(new THREE.Mesh(
    new THREE.LatheGeometry([new THREE.Vector2(id / 2, 0), new THREE.Vector2(od / 2, 0), new THREE.Vector2(od / 2, -len), new THREE.Vector2(id / 2, -len)], 28),
    mat,
  ));
  g.add(m);
  return tag(g, bom, massDensity * Math.PI * ((od / 2) ** 2 - (id / 2) ** 2) * len);
}

/** Orient a screw/nut group whose axis is −Y so that its axis points along `dir` ('-y' default). */
export function orient(obj, dir) {
  const map = {
    '-y': [0, 0, 0], '+y': [Math.PI, 0, 0], '+x': [0, 0, Math.PI / 2], '-x': [0, 0, -Math.PI / 2],
    '+z': [-Math.PI / 2, 0, 0], '-z': [Math.PI / 2, 0, 0],
  };
  obj.rotation.set(...map[dir]);
  return obj;
}

/**
 * Female rod end, ISO 12240-4 dimension series K, size 8 (e.g. SKF SI 8 E / Schaeffler GIKR 8 / "rotin SI8").
 * d 8 bore, ball dk 15.875 wide B 12, housing C1 9, head Ø D 24, centre → shank end h 36, shank Ø d4 12.5 with
 * M8 female thread (left- or right-hand). Origin = ball centre, bore axis = Y, shank along +X.
 */
export const ROD_END_8 = { d: 8, dk: 15.875, B: 12, C1: 9, D: 24, h: 36, d4: 12.5, thread: 12 };
export function rodEndFemale(left = false) {
  const R = ROD_END_8;
  const g = new THREE.Group();
  // housing eye (ring) + neck + shank with wrench flats
  const eye = new THREE.Mesh(new THREE.LatheGeometry([
    new THREE.Vector2(R.dk / 2 - 0.4, -R.C1 / 2), new THREE.Vector2(R.D / 2, -R.C1 / 2), new THREE.Vector2(R.D / 2, R.C1 / 2), new THREE.Vector2(R.dk / 2 - 0.4, R.C1 / 2),
  ], 32), MAT.zinc);
  const shank = new THREE.Mesh(new THREE.CylinderGeometry(R.d4 / 2, R.d4 / 2, R.h - R.D / 2 + 1, 6), MAT.zinc);
  shank.rotation.z = Math.PI / 2;
  shank.position.x = R.D / 2 - 1 + (R.h - R.D / 2 + 1) / 2;
  const neck = new THREE.Mesh(new THREE.BoxGeometry(6, R.C1, R.d4 + 2), MAT.zinc);
  neck.position.x = R.D / 2 - 1;
  // ball (truncated sphere, width B) with bore
  const ball = new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 9 }, (_, i) => {
    const y = -R.B / 2 + (i / 8) * R.B;
    return new THREE.Vector2(Math.sqrt((R.dk / 2) ** 2 - y * y), y);
  }).concat([new THREE.Vector2(R.d / 2, R.B / 2), new THREE.Vector2(R.d / 2, -R.B / 2)]), 28), MAT.steel);
  if (left) { // left-hand thread marked with a groove on the shank (as on real LH rod ends)
    const groove = new THREE.Mesh(new THREE.TorusGeometry(R.d4 / 2, 0.5, 6, 6), MAT.blackOxide);
    groove.rotation.y = Math.PI / 2;
    groove.position.x = R.h - 6;
    g.add(groove);
  }
  g.add(eye, neck, shank, ball);
  return tag(g, `Đầu rotin cái M8 ${left ? 'ren TRÁI' : 'ren phải'} (ISO 12240-4 SI8, lỗ Ø8)`, 0.035);
}

/**
 * Tie rod = M8 threaded rod + 2 female rod ends (one LH, one RH, so turning the rod adjusts the length) + 2 jam nuts.
 * Built along +X from rod-end centre A (origin) to centre B; poseTieRod() moves it between two points.
 */
export function tieRod() {
  const R = ROD_END_8;
  const g = new THREE.Group();
  const a = rodEndFemale(false);
  const b = rodEndFemale(true);
  b.rotation.y = Math.PI; // shank back towards A
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 1, 12), MAT.zinc);
  rod.rotation.z = Math.PI / 2;
  const nutA = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 7.4, 5, 6), MAT.zinc);
  nutA.rotation.z = Math.PI / 2;
  const nutB = nutA.clone();
  g.add(a, b, rod, nutA, nutB);
  g.userData.tie = { b, rod, nutA, nutB };
  return g;
}
export function poseTieRod(g, A, B) {
  const R = ROD_END_8;
  const dir = B.clone().sub(A);
  const L = dir.length();
  g.position.copy(A);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
  const t = g.userData.tie;
  t.b.position.x = L;
  const r0 = R.h - R.thread, r1 = L - R.h + R.thread; // threaded rod, 12 mm engaged in each rod end
  t.rod.position.x = (r0 + r1) / 2;
  t.rod.scale.y = Math.max(r1 - r0, 1);
  t.nutA.position.x = R.h + 2.5;
  t.nutB.position.x = L - R.h - 2.5;
  g.userData.rodLen = r1 - r0;
}
