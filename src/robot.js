import * as THREE from 'three';
import { ROBOT_GROUPS, STROLLER_GROUPS, AXLE_X, v3, scale, sub, dot, qrot, clamp } from './util.js';
import { buildAssembly, billOfMaterials } from './design/assembly.js';
import { SPEC } from './design/spec.js';
import { createLinkage } from './design/linkage.js';
import { poseTieRod } from './design/geom.js';

/**
 * Front drive module built from the detailed assembly (src/design/assembly.js):
 *  - stroller side: 2020 cross bar + split leg clamps (rigid with the stroller → colliders on the stroller body)
 *  - module: 2020 frame bolted under the cross bar (fixed joint), posts, kart U brackets, tray, servo, battery
 *  - 2 kart knuckles on M10 kingpins (revolute joints; servo + horn + tie rods = torque-limited joint motors)
 *  - 2 × 8.5" hub motors on revolute joints on the knuckles (axle in a welded dropout plate)
 */
const mm = 0.001;
export const MODULE = {
  wheelR: SPEC.hub.r * mm,
  wheelHalfW: SPEC.hub.halfW * mm,
  wheelX: SPEC.rack.hubX * mm,
  steerMax: (SPEC.rack.steerMaxDeg * Math.PI) / 180,
};

/** Add a part's collider (assembly mm) to `body`, with A-frame → body-local offset `off` (m). */
function addCollider(world, RAPIER, body, part, off, baseGroups, extraMass = 0) {
  const c = part.collider;
  const pos = [c.pos[0] * mm + off.x, c.pos[1] * mm + off.y, c.pos[2] * mm + off.z];
  let desc = c.cylinder
    ? RAPIER.ColliderDesc.cylinder(c.cylinder[0] * mm, c.cylinder[1] * mm)
    : RAPIER.ColliderDesc.cuboid(c.half[0] * mm, c.half[1] * mm, c.half[2] * mm);
  desc = desc.setTranslation(...pos).setMass(Math.max((part.massKg ?? 0) + extraMass, 0.001)).setFriction(0.5);
  if (c.rotY) {
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.rotY);
    desc.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }
  desc.setCollisionGroups(baseGroups);
  return world.createCollider(desc, body);
}

/** Put all parts matching `pick` into a visual group (scaled to metres) and colliders on `body`. */
function attachParts(ctx, body, parts, pick, off, baseGroups) {
  const { world, RAPIER, scene, sync } = ctx;
  const mine = parts.filter((p) => !p.detailOnly && (typeof pick === 'string' ? p.group === pick : pick(p)));
  // parts without colliders (hardware, small items) → lump their mass onto the heaviest collider part
  const loose = mine.filter((p) => !p.collider).reduce((s, p) => s + (p.massKg ?? 0), 0);
  const heaviest = mine.filter((p) => p.collider).sort((a, b) => (b.massKg ?? 0) - (a.massKg ?? 0))[0];
  const wrap = new THREE.Group();
  wrap.scale.setScalar(mm);
  wrap.position.set(off.x, off.y, off.z);
  for (const p of mine) {
    wrap.add(p.obj);
    if (p.collider) addCollider(world, RAPIER, body, p, off, baseGroups, p === heaviest ? loose : 0);
  }
  const holder = new THREE.Group();
  holder.add(wrap);
  scene.add(sync.add(body, holder));
  return { holder, massKg: mine.reduce((s, p) => s + (p.massKg ?? 0), 0) };
}

/** Yaw of body b relative to body a (rad, about a's up axis, + = left). */
function relYaw(a, b) {
  const ar = a.rotation();
  const fa = qrot(ar, v3(0, 0, 1));
  const fb = qrot(b.rotation(), v3(0, 0, 1));
  const up = qrot(ar, v3(0, 1, 0));
  const c = { x: fa.y * fb.z - fa.z * fb.y, y: fa.z * fb.x - fa.x * fb.z, z: fa.x * fb.y - fa.y * fb.x };
  return Math.atan2(dot(c, up), dot(fa, fb));
}

export function createDriveModule(ctx, pos) {
  const { world, RAPIER, scene, sync } = ctx;
  const K = SPEC.rack;
  const { parts } = buildAssembly();
  const bom = billOfMaterials(parts);
  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setAdditionalSolverIterations(4),
  );
  // module body origin = axle centre → A-frame offset (0, −axle, 0)
  const modOff = v3(0, -SPEC.y.axle * mm, 0);
  const { holder: group } = attachParts(ctx, body, parts, 'module', modOff, ROBOT_GROUPS);

  // ---- steering knuckles: own bodies on the M10 kingpins ----
  const knuckles = [];
  {
    for (const kp of parts.filter((p) => p.group === 'knuckle' && p.pivot)) {
      const sx = kp.side;
      const pv = kp.pivot;
      const wpos = v3(pos.x + pv[0] * mm, pos.y + (pv[1] - SPEC.y.axle) * mm, pos.z + pv[2] * mm);
      const kb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(wpos.x, wpos.y, wpos.z).setAdditionalSolverIterations(4));
      const kOff = v3(-pv[0] * mm, -pv[1] * mm, -pv[2] * mm);
      attachParts(ctx, kb, parts, (p) => p.group === 'knuckle' && (p.side ?? Math.sign(p.obj.position.x)) === sx, kOff, ROBOT_GROUPS);
      const j = world.createImpulseJoint(
        RAPIER.JointData.revolute(v3(pv[0] * mm, (pv[1] - SPEC.y.axle) * mm, pv[2] * mm), v3(0, 0, 0), v3(0, 1, 0)), body, kb, true,
      );
      j.setContactsEnabled(false);
      const lim = ((K.steerMaxDeg + 3) * Math.PI) / 180; // rack end stops
      j.setLimits(-lim, lim);
      j.configureMotorModel(RAPIER.MotorModel.ForceBased);
      // one servo drives both knuckles: F_tip = T / r_horn shared by 2 tie rods → per knuckle F/2 × arm length
      j.setMotorMaxForce(((SPEC.servo.torqueNm / (SPEC.servo.hornR * mm)) * K.armLen * mm) / 2);
      j.configureMotorPosition(0, 400, 12);
      knuckles.push({ side: sx, body: kb, joint: j, pivot: pv, eye: kp.eye, target: 0 });
    }
  }

  // ---- hub-motor wheels ----
  const wheels = [];
  for (const wp of parts.filter((p) => p.group === 'wheel')) {
    const side = wp.side;
    const kn = knuckles.find((k) => k.side === side);
    const parent = kn.body;
    const local = v3(side * (K.hubX - K.kingpinX) * mm, (SPEC.y.axle - K.tubeY) * mm, 0);
    const wpos = v3(pos.x + side * K.hubX * mm, pos.y, pos.z);
    const wb = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(wpos.x, wpos.y, wpos.z).setCcdEnabled(true),
    );
    const R = MODULE.wheelR, hw = MODULE.wheelHalfW, br = 0.015;
    const collider = world.createCollider(
      // pneumatic 8.5x2 tyre: rounded cylinder (radius + shoulder)
      RAPIER.ColliderDesc.roundCylinder(hw - br, R - br, br).setRotation(AXLE_X)
        .setMass(wp.massKg).setFriction(1.0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        .setCollisionGroups(ROBOT_GROUPS),
      wb,
    );
    const j = world.createImpulseJoint(RAPIER.JointData.revolute(local, v3(0, 0, 0), v3(1, 0, 0)), parent, wb, true);
    j.setContactsEnabled(false);
    const vis = new THREE.Group();
    wp.obj.position.set(0, 0, 0);
    wp.obj.scale.setScalar(1);
    vis.add(wp.obj);
    scene.add(sync.add(wb, vis));
    wheels.push({ body: wb, parent, collider, side, torque: 0, omega: 0, normal: 0 });
  }

  const gyro = { i: 0 };
  const LK = createLinkage();
  const mod = {
    body, wheels, group, gyro, bom, parts, knuckles,
    mass: () => body.mass() + knuckles.reduce((s, k) => s + k.body.mass(), 0) + wheels.reduce((s, w) => s + w.body.mass(), 0),
    /**
     * Mount on the stroller: stroller-side parts become colliders of the stroller body (they are clamped
     * rigidly to its legs); the module frame is bolted under the cross bar (fixed joint).
     * legBottomLocal: point between the leg bottoms in the stroller frame (= A-frame (0, legBottomY, 0)).
     */
    mountTo(stroller, legBottomLocal) {
      const sb = stroller.body;
      const sOff = v3(legBottomLocal.x, legBottomLocal.y - SPEC.y.legBottom * mm, legBottomLocal.z);
      const { holder, massKg } = attachParts(ctx, sb, parts, 'stroller', sOff, STROLLER_GROUPS);
      mod.strollerSideMassKg = massKg;
      mod.adapterGroup = holder;
      mod.stroller = stroller;
      const jd = RAPIER.JointData.fixed(
        v3(sOff.x, SPEC.y.legBottom * mm + sOff.y, sOff.z), { x: 0, y: 0, z: 0, w: 1 },
        v3(0, (SPEC.y.legBottom - SPEC.y.axle) * mm, 0), { x: 0, y: 0, z: 0, w: 1 },
      );
      const fj = world.createImpulseJoint(jd, sb, body, true);
      fj.setContactsEnabled(false);
      return fj;
    },
    /**
     * Apply hub-motor torques + steering for one physics sub-step.
     * input: { throttle [-1,1], steer [-1,1] (+ = left), brake }
     * params: { stallTorque, noLoadOmega, gyro, dt }
     * Stick → Ackermann wheel angles (servo through horn + tie rods, torque-limited joint motors),
     * hub-motor torques scaled by each wheel's distance to the turn centre (electronic differential).
     */
    drive(input, params) {
      const L = K.wheelbase * mm;
      const kp = K.kingpinX * mm;
      let dc = input.steer * LK.maxCentre; // requested mean wheel angle
      if (params.gyro) {
        // heading hold: trim the steering angle from the yaw-rate gyro when the stick is centred
        const q = mod.stroller.body.rotation();
        const yawRate = dot(mod.stroller.body.angvel(), qrot(q, v3(0, 1, 0)));
        const turning = Math.abs(input.steer) > 0.05;
        gyro.i = turning ? 0 : clamp(gyro.i - yawRate * params.dt, -0.2, 0.2);
        if (!turning) dc += clamp(1.5 * gyro.i - 0.15 * yawRate, -0.12, 0.12);
      }
      // servo horn angle (φ = phiLeft at full left), slew ≈ 0.15 s / 60° at no load, slower under load
      const phiT = clamp(dc / LK.maxCentre, -1, 1) * LK.phiLeft;
      const slew = 5.5 * params.dt;
      mod.phi = (mod.phi ?? 0) + clamp(phiT - (mod.phi ?? 0), -slew, slew);
      // knuckle angles follow from the linkage (horn tip + fixed-length tie rods)
      const ang = LK.angles(mod.phi);
      const ratio = { 1: 1, '-1': 1 };
      for (const k of knuckles) {
        k.target = ang[k.side];
        k.joint.configureMotorPosition(k.target, 400, 12);
      }
      if (Math.abs(ang[1] + ang['-1']) > 2e-4) {
        // turn centre on the rear-axle line, averaged from both front wheels (linkage is not perfect Ackermann)
        const R = [1, -1].reduce((acc, sd) => acc + (sd * kp + L / Math.tan(ang[sd])) / 2, 0);
        for (const sd of [1, -1]) ratio[sd] = Math.hypot(R - sd * kp, L) / Math.hypot(R, L);
      }
      const sm = Math.max(ratio[1], ratio['-1'], 1);
      const { stallTorque: Ts, noLoadOmega: W0 } = params;
      for (const w of wheels) {
        const axis = qrot(w.parent.rotation(), v3(1, 0, 0));
        const omega = dot(sub(w.body.angvel(), w.parent.angvel()), axis);
        const cmd = (input.throttle * ratio[w.side]) / sm;
        const tau = input.brake || Math.abs(input.throttle) < 0.02
          ? clamp(-omega * (Ts / W0) * 6, -Ts, Ts)
          : clamp(Ts * cmd - (Ts / W0) * omega, -Ts, Ts);
        w.torque = tau;
        w.omega = omega;
        w.body.addTorque(scale(axis, tau), true);
        w.parent.addTorque(scale(axis, -tau), true);
      }
    },
    /** Steering angle: mean knuckle angle, rad, + = left. */
    steerAngle() {
      return knuckles.reduce((s, k) => s + relYaw(body, k.body), 0) / Math.max(knuckles.length, 1);
    },
    /** Pose the servo horn and tie rods from the horn angle and the knuckle angles (visual only). */
    updateVisuals() {
      const horn = parts.find((p) => p.dynamic === 'horn');
      const phi = mod.phi ?? 0;
      horn.obj.rotation.y = SPEC.servo.hornDir * phi;
      const [tx, tz] = LK.tip(phi);
      for (const tr of parts.filter((p) => p.dynamic === 'tierod')) {
        const k = knuckles.find((kk) => kk.side === tr.side);
        const [ex, ez] = LK.eye(tr.side, relYaw(body, k.body));
        poseTieRod(tr.obj, new THREE.Vector3(tx, tr.rackEnd[1], tz), new THREE.Vector3(ex, k.eye[1], ez));
      }
    },
    /** Measure ground normal force on each drive wheel from solver contact impulses. */
    measureContacts(dt) {
      for (const w of wheels) {
        let imp = 0;
        world.contactPairsWith(w.collider, (other) => {
          world.contactPair(w.collider, other, (manifold) => {
            for (let i = 0; i < manifold.numContacts(); i++) imp += manifold.contactImpulse(i);
          });
        });
        w.normal += (imp / dt - w.normal) * 0.05;
      }
    },
    power: () => wheels.reduce((s, w) => s + w.torque * w.omega, 0),
    resetForces() {
      for (const b of [body, ...knuckles.map((k) => k.body), ...wheels.map((w) => w.body)]) { b.resetForces(true); b.resetTorques(true); }
    },
  };
  return mod;
}
