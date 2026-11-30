// Visual model of the real stroller (Joie Litetrax 4 class) in assembly frame A (mm), front casters removed.
// Geometry comes from SPEC.stroller (published overall size + estimates from photos). Not a brand replica:
// only the frame layout that matters for fitting the drive module (legs, seat, basket, wheels, handle).
import * as THREE from 'three';
import { SPEC } from './spec.js';

const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.5, roughness: 0.45 });
const fabricMat = new THREE.MeshStandardMaterial({ color: 0x9a9893, roughness: 0.9, side: THREE.DoubleSide });
const meshMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.9, transparent: true, opacity: 0.85, side: THREE.DoubleSide });
const tyreMat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 });
const hubMat = new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.6 });

const V = (x, y, z) => new THREE.Vector3(x, y, z);
function tubeBetween(a, b, r, mat = frameMat) {
  const d = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 16), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
  m.castShadow = true;
  return m;
}
function quad(a, b, c, d, mat) {
  const g = new THREE.BufferGeometry().setFromPoints([a, b, c, a, c, d]);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

/** Key points of the frame (mm, frame A). Shared by the visual, the physics colliders and the tests. */
export function strollerPoints(S = SPEC) {
  const T = S.stroller;
  const legX = S.legSpacing / 2;
  const hinge = (sx) => V(sx * T.hingeX, T.legTopY, T.legTopZ);
  return {
    legBottom: (sx) => V(sx * legX, S.legBottomY, 0),
    hinge,
    rearAxle: (sx) => V(sx * T.rearTrack / 2, T.rearWheelD / 2, T.rearAxleZ),
    handle: (sx) => V(sx * T.handleW / 2, T.handleY, T.handleZ),
  };
}

export function rearWheelMesh() {
  const T = SPEC.stroller;
  const r = T.rearWheelD / 2, w = T.rearWheelW;
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(r - 14, 14, 12, 40), tyreMat);
  tyre.rotation.y = Math.PI / 2;
  tyre.scale.set(1, 1, w / 28);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r - 26, r - 26, w * 0.7, 32), hubMat);
  hub.rotation.z = Math.PI / 2;
  g.add(tyre, hub);
  return g;
}

/** Stroller body (no rear wheels), frame A, mm. */
export function strollerBodyMesh() {
  const S = SPEC, T = S.stroller, P = strollerPoints();
  const g = new THREE.Group();
  for (const sx of [-1, 1]) {
    const h = P.hinge(sx);
    g.add(tubeBetween(P.legBottom(sx), h, 11)); // front leg (Ø22)
    g.add(tubeBetween(P.rearAxle(sx).clone().add(V(-sx * 30, 0, 0)), h, 11)); // rear leg
    g.add(tubeBetween(h, P.handle(sx), 12)); // handle side tube
    // seat side rail
    g.add(tubeBetween(V(sx * T.seat.w / 2, T.seat.yFront, T.seat.zFront), V(sx * T.seat.w / 2, T.seat.yBack, T.seat.zBack), 8));
    // caster housing stub left on the leg (plastic socket) — the leg ends here
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(15, 15, 30, 16), frameMat);
    sock.position.copy(P.legBottom(sx)).add(V(0, 15, 0));
    g.add(sock);
  }
  // handle bar + bumper bar + footrest
  g.add(tubeBetween(P.handle(-1), P.handle(1), 14));
  g.add(tubeBetween(V(-T.seat.w / 2 - 20, T.bumper.y, T.bumper.z), V(T.seat.w / 2 + 20, T.bumper.y, T.bumper.z), 12));
  g.add(quad(V(-T.footrest.w / 2, T.footrest.y, T.footrest.z), V(T.footrest.w / 2, T.footrest.y, T.footrest.z), V(T.footrest.w / 2, T.seat.yFront - 20, T.seat.zFront), V(-T.footrest.w / 2, T.seat.yFront - 20, T.seat.zFront), fabricMat));
  // seat + backrest
  const sw = T.seat.w / 2;
  g.add(quad(V(-sw, T.seat.yFront, T.seat.zFront), V(sw, T.seat.yFront, T.seat.zFront), V(sw, T.seat.yBack, T.seat.zBack), V(-sw, T.seat.yBack, T.seat.zBack), fabricMat));
  g.add(quad(V(-sw, T.seat.yBack, T.seat.zBack), V(sw, T.seat.yBack, T.seat.zBack), V(sw, T.back.yTop, T.back.zTop), V(-sw, T.back.yTop, T.back.zTop), fabricMat));
  // canopy (half dome over the seat)
  const can = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12, 0, Math.PI, 0, Math.PI / 2), fabricMat);
  can.rotation.y = Math.PI / 2;
  can.scale.set(1, 0.55, 0.95);
  can.position.set(0, T.back.yTop + 30, T.back.zTop + 40);
  can.rotation.x = -0.35;
  g.add(can);
  // basket (open box of mesh fabric)
  const B = T.basket, bw = B.w / 2;
  const box = new THREE.Mesh(new THREE.BoxGeometry(B.w, B.yTop - B.yBot, B.zFront - B.zRear), meshMat);
  box.position.set(0, (B.yTop + B.yBot) / 2, (B.zFront + B.zRear) / 2);
  g.add(box);
  // child (simple seated figure for scale)
  const kid = new THREE.Group();
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(85, 160, 6, 12), new THREE.MeshStandardMaterial({ color: 0xf5c6a5, roughness: 0.8 }));
  torso.position.set(0, T.child.y + 40, T.child.z - 60);
  torso.rotation.x = -0.35;
  const head = new THREE.Mesh(new THREE.SphereGeometry(80, 20, 14), torso.material);
  head.position.set(0, T.child.y + 230, T.child.z - 140);
  kid.add(torso, head);
  kid.name = 'child';
  g.add(kid);
  return g;
}

/** Axis-aligned boxes (mm, frame A) of the stroller volumes that the module must not hit. */
export function strollerKeepOut() {
  const T = SPEC.stroller, B = T.basket;
  return [
    { name: 'giỏ đồ', min: [-B.w / 2, B.yBot, B.zRear], max: [B.w / 2, B.yTop, B.zFront] },
    { name: 'để chân', min: [-T.footrest.w / 2, T.footrest.y - 10, T.seat.zFront], max: [T.footrest.w / 2, T.seat.yFront, T.footrest.z + 10] },
  ];
}
