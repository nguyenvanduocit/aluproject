import * as THREE from 'three';
import { STROLLER_GROUPS, AXLE_X, GRAVITY, v3, add, scale, sub, dot, qrot } from './util.js';
import { SPEC } from './design/spec.js';
import { strollerBodyMesh, strollerPoints, rearWheelMesh } from './design/strollerModel.js';

/**
 * The real stroller (Joie Litetrax 4 class, SPEC.stroller) with its two front casters removed. Front faces +Z.
 * The front legs sit on the drive module (see robot.js). Rolling resistance is applied as a torque on every wheel.
 */
// Stroller body frame: origin at frame-A (0, 300, −320) mm, i.e. 300 mm up and 320 mm behind the leg bottoms.
const T = SPEC.stroller;
const A2B = (p) => v3(p.x / 1000, (p.y - 300) / 1000, (p.z + 320) / 1000);
export const STROLLER = {
  frameMass: T.mass - 2 * 0.6,
  rearR: T.rearWheelD / 2000,
  crr: 0.02, // rolling-resistance coefficient (stroller tyres on pavement)
  legBottomLocal: A2B({ x: 0, y: SPEC.legBottomY, z: 0 }), // centre between front-leg bottoms (casters removed)
  rearAxleZ: (T.rearAxleZ + 320) / 1000,
};

export function createStroller({ world, RAPIER, scene, sync }, pos, loadKg) {
  const S = STROLLER;
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setAdditionalSolverIterations(4),
  );
  // visual: the parametric model of the real stroller (frame A, mm) → body frame (m)
  const group = new THREE.Group();
  const vis = strollerBodyMesh();
  vis.scale.setScalar(0.001);
  vis.position.set(0, -0.3, 0.32);
  const kid = vis.getObjectByName('child');
  group.add(vis);
  // colliders: oriented boxes between frame points (mm), mass shares of the frame
  const P = strollerPoints();
  const seg = (a, b, r, kg) => {
    const d = b.clone().sub(a);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const c = A2B(a.clone().add(b).multiplyScalar(0.5));
    world.createCollider(RAPIER.ColliderDesc.cuboid(r / 1000, d.length() / 2000, r / 1000).setTranslation(c.x, c.y, c.z)
      .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setMass(kg).setFriction(0.5).setCollisionGroups(STROLLER_GROUPS), body);
  };
  const box = (min, max, kg) => {
    const c = A2B({ x: (min[0] + max[0]) / 2, y: (min[1] + max[1]) / 2, z: (min[2] + max[2]) / 2 });
    world.createCollider(RAPIER.ColliderDesc.cuboid((max[0] - min[0]) / 2000, (max[1] - min[1]) / 2000, (max[2] - min[2]) / 2000)
      .setTranslation(c.x, c.y, c.z).setMass(kg).setFriction(0.5).setCollisionGroups(STROLLER_GROUPS), body);
  };
  const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
  const fm = S.frameMass;
  for (const sx of [-1, 1]) {
    seg(P.legBottom(sx), P.hinge(sx), 12, fm * 0.06);
    seg(P.rearAxle(sx), P.hinge(sx), 12, fm * 0.06);
    seg(P.hinge(sx), P.handle(sx), 12, fm * 0.07);
  }
  seg(P.handle(-1), P.handle(1), 15, fm * 0.04);
  const sw = T.seat.w / 2;
  seg(V3(0, T.seat.yFront, T.seat.zFront), V3(0, T.seat.yBack, T.seat.zBack), sw, fm * 0.14); // seat (wide flat box)
  seg(V3(0, T.seat.yBack, T.seat.zBack), V3(0, T.back.yTop, T.back.zTop), sw, fm * 0.12); // backrest
  box([-280, T.back.yTop - 40, T.back.zTop - 60], [280, T.back.yTop + 140, T.back.zTop + 300], fm * 0.13); // canopy
  const B = T.basket;
  box([-B.w / 2, B.yBot, B.zRear], [B.w / 2, B.yBot + 10, B.zFront], fm * 0.08); // basket floor
  box([-T.seat.w / 2 - 20, T.bumper.y - 12, T.bumper.z - 12], [T.seat.w / 2 + 20, T.bumper.y + 12, T.bumper.z + 12], fm * 0.04); // bumper
  box([-T.footrest.w / 2, T.footrest.y - 10, T.footrest.z - 40], [T.footrest.w / 2, T.footrest.y + 10, T.footrest.z + 10], fm * 0.06); // footrest
  box([-260, T.legTopY - 30, T.legTopZ - 60], [260, T.legTopY + 30, T.legTopZ + 60], fm * 0.20); // hinges + fold mechanism + seat frame
  // load (toddler + bags) at the seat — mass adjustable at runtime
  const lc = A2B({ x: 0, y: T.child.y, z: T.child.z });
  const loadCol = world.createCollider(
    RAPIER.ColliderDesc.cuboid(0.12, 0.15, 0.1).setTranslation(lc.x, lc.y, lc.z)
      .setMass(Math.max(loadKg, 0.01)).setCollisionGroups(STROLLER_GROUPS),
    body,
  );
  const loadMesh = kid;
  scene.add(sync.add(body, group));

  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1f1f1f, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xe5e7eb, metalness: 0.5 });
  const wheels = []; // { body, parent, r }

  const makeWheel = (parentBody, anchorLocal, worldPos, r, halfW) => {
    const wb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(worldPos.x, worldPos.y, worldPos.z).setCcdEnabled(true),
    );
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(halfW, r).setRotation(AXLE_X).setMass(0.5).setFriction(0.9)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min).setCollisionGroups(STROLLER_GROUPS),
      wb,
    );
    const j = world.createImpulseJoint(RAPIER.JointData.revolute(anchorLocal, v3(0, 0, 0), v3(1, 0, 0)), parentBody, wb, true);
    j.setContactsEnabled(false);
    const wm = rearWheelMesh();
    wm.scale.setScalar(0.001);
    const wg = new THREE.Group();
    wg.add(wm);
    scene.add(sync.add(wb, wg));
    wheels.push({ body: wb, parent: parentBody, r });
  };

  // rear fixed wheels: centre height = rearR above ground
  for (const sx of [-1, 1]) {
    const a = A2B(P.rearAxle(sx));
    makeWheel(body, a, add(pos, a), S.rearR, T.rearWheelW / 2000);
  }


  const stroller = {
    body, wheels, loadCol, loadMesh, group,
    mass: () => body.mass() + wheels.reduce((s, w) => s + w.body.mass(), 0),
    setLoad(kg) {
      loadCol.setMass(Math.max(kg, 0.01));
      loadMesh.visible = kg > 0.5;
      body.wakeUp();
    },
    /** Rolling resistance torque on each wheel (and reaction on its parent). */
    rollingResistance() {
      const nPerWheel = (stroller.mass() * GRAVITY) / wheels.length;
      for (const w of wheels) {
        const axis = qrot(w.body.rotation(), v3(1, 0, 0));
        const omega = dot(sub(w.body.angvel(), w.parent.angvel()), axis);
        const tau = -S.crr * nPerWheel * w.r * Math.tanh(omega / 0.3);
        w.body.addTorque(scale(axis, tau), true);
        w.parent.addTorque(scale(axis, -tau), true);
      }
    },
    resetForces() {
      for (const b of [body, ...wheels.map((w) => w.body)]) { b.resetForces(true); b.resetTorques(true); }
    },
  };
  return stroller;
}
