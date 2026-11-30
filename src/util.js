import * as THREE from 'three';

// Collision groups: (membership << 16) | filter
export const G = { GROUND: 0x1, ROBOT: 0x2, STROLLER: 0x4, PROP: 0x8 };
export const groups = (member, filter) => (member << 16) | filter;
// drive module and stroller are clamped together, so they don't collide with each other
export const ROBOT_GROUPS = groups(G.ROBOT, G.GROUND | G.PROP);
export const STROLLER_GROUPS = groups(G.STROLLER, G.GROUND | G.PROP);
export const STATIC_GROUPS = groups(G.GROUND, 0xffff);
export const PROP_GROUPS = groups(G.PROP, 0xffff);

export const GRAVITY = 9.81;

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();

/** Euler (radians) -> Rapier rotation {x,y,z,w} */
export function rot(x = 0, y = 0, z = 0) {
  _q.setFromEuler(_e.set(x, y, z));
  return { x: _q.x, y: _q.y, z: _q.z, w: _q.w };
}

/** Rotation that turns a Y-axis cylinder into an X-axis (wheel axle) cylinder. */
export const AXLE_X = rot(0, 0, Math.PI / 2);

export const v3 = (x, y, z) => ({ x, y, z });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const scale = (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a, b) => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
export const len = (a) => Math.hypot(a.x, a.y, a.z);

/** Rotate vector v by quaternion q (Rapier format). */
export function qrot(q, v) {
  const t = scale(cross(q, v), 2);
  return add(add(v, scale(t, q.w)), cross(q, t));
}

/** Local point on body -> world point. */
export function toWorld(body, p) {
  return add(body.translation(), qrot(body.rotation(), p));
}

/** World velocity of a world-space point attached to body. */
export function pointVel(body, p) {
  return add(body.linvel(), cross(body.angvel(), sub(p, body.worldCom())));
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/**
 * Registry linking rigid bodies to Three.js objects so they can be synced each frame.
 */
export class Sync {
  constructor() { this.items = []; }
  add(body, obj) { this.items.push({ body, obj }); return obj; }
  update() {
    for (const { body, obj } of this.items) {
      const t = body.translation();
      const r = body.rotation();
      obj.position.set(t.x, t.y, t.z);
      obj.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }
}

/** Box mesh matching a cuboid collider (half extents). */
export function boxMesh(hx, hy, hz, mat, pos = [0, 0, 0], r = null) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(hx * 2, hy * 2, hz * 2), mat);
  m.position.set(...pos);
  if (r) m.quaternion.set(r.x, r.y, r.z, r.w);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Wheel visual: tire + hub + spokes so rotation is visible. Axle along X. */
export function wheelMesh(radius, width, tireMat, hubMat) {
  const g = new THREE.Group();
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 28), tireMat);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.55, radius * 0.55, width * 1.04, 20), hubMat);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(width * 1.1, radius * 1.5, radius * 0.14), tireMat);
    spoke.rotation.x = (i * Math.PI) / 3;
    g.add(spoke);
  }
  return g;
}
