import { createDriveModule, MODULE } from './robot.js';
import { createStroller, STROLLER } from './stroller.js';
import { v3, add, sub, scale, dot, qrot, GRAVITY } from './util.js';
import { SPEC } from './design/spec.js';

/**
 * Stroller + front drive module clamped together. Shared by the browser app and the headless tests.
 */
export function createRig(ctx, origin, loadKg) {
  const sPos = add(origin, v3(0, 0.3, 0));
  const stroller = createStroller(ctx, sPos, loadKg);
  const legWorld = add(sPos, STROLLER.legBottomLocal);
  const mod = createDriveModule(ctx, v3(legWorld.x, MODULE.wheelR, legWorld.z));
  mod.mountTo(stroller, STROLLER.legBottomLocal);

  const bodies = () => [stroller.body, ...stroller.wheels.map((w) => w.body), mod.body, ...mod.knuckles.map((k) => k.body), ...mod.wheels.map((w) => w.body)];
  const rig = {
    stroller, mod, bodies,
    wheelbase: STROLLER.legBottomLocal.z - STROLLER.rearAxleZ,
    mass: () => stroller.mass() + mod.mass(),
    /** Whole-assembly centre of mass in the stroller frame. */
    comLocal(list = bodies(), extra = []) {
      let m = 0; let c = v3(0, 0, 0);
      for (const b of list) { m += b.mass(); c = add(c, scale(b.worldCom(), b.mass())); }
      const r = stroller.body.rotation();
      const toLocal = (p) => qrot({ x: -r.x, y: -r.y, z: -r.z, w: r.w }, sub(p, stroller.body.translation()));
      c = toLocal(scale(c, 1 / m));
      // extra point masses given in the stroller frame
      for (const e of extra) { c = scale(add(scale(c, m), scale(e.p, e.m)), 1 / (m + e.m)); m += e.m; }
      return c;
    },
    /** Tip-back numbers for a centre of mass (b ahead of the rear axle, h above the ground), total mass m. */
    tipBack(m, com) {
      const b = com.z - STROLLER.rearAxleZ;
      const h = com.y + 0.3;
      const handleArm = STROLLER.rearAxleZ - (SPEC.stroller.handleZ + 320) / 1000; // rear axle → handle, horizontal
      return {
        m, b, h,
        tipBackSlope: (Math.atan2(b, h) * 180) / Math.PI, // uphill slope where the front lifts
        frontLiftAccel: (GRAVITY * b) / h, // forward acceleration that would lift the front
        bagMax: (m * b) / handleArm, // bag on the push handle that lifts the front
      };
    },
    /** The same stroller + load on its original front casters (module removed), for comparison. */
    original() {
      const casters = { m: 2 * 0.6, p: v3(0, STROLLER.legBottomLocal.y - 0.05, STROLLER.legBottomLocal.z) };
      const list = [stroller.body, ...stroller.wheels.map((w) => w.body)];
      const com = rig.comLocal(list, [casters]);
      return rig.tipBack(stroller.mass() + casters.m, com);
    },
    step(world, input, params, dt) {
      stroller.resetForces();
      mod.resetForces();
      mod.drive(input, params);
      stroller.rollingResistance();
      world.step();
      mod.measureContacts(dt);
    },
    /** Steering angle: mean knuckle angle, rad, + = left. */
    steerAngle: () => mod.steerAngle(),
    /** Pitch of the stroller (+ = nose up). */
    pitch() {
      const f = qrot(stroller.body.rotation(), v3(0, 0, 1));
      return Math.asin(Math.max(-1, Math.min(1, f.y)));
    },
    forwardSpeed() {
      return dot(stroller.body.linvel(), qrot(stroller.body.rotation(), v3(0, 0, 1)));
    },
    /**
     * Static capability estimate.
     * Front-wheel drive: going uphill, weight shifts to the rear wheels, so the drive wheels' load is
     * N_f = m g (b cosθ − h sinθ) / L, where b = COM ahead of the rear axle, h = COM height.
     */
    capability({ stallTorque, mu, crr = 0.02 }) {
      const m = rig.mass();
      const com = rig.comLocal();
      const b = com.z - STROLLER.rearAxleZ;
      const h = com.y + 0.3;
      const L = rig.wheelbase;
      const fMotor = (2 * stallTorque) / MODULE.wheelR;
      const at = (th) => {
        const nF = Math.max(0, (m * GRAVITY * (b * Math.cos(th) - h * Math.sin(th))) / L);
        const drive = Math.min(fMotor, mu * nF);
        const need = m * GRAVITY * (Math.sin(th) + crr * Math.cos(th));
        return { nF, drive, need, limit: fMotor < mu * nF ? 'motor' : 'bám đường' };
      };
      let maxSlope = 0;
      for (let d = 0; d <= 40; d += 0.25) { const r = at((d * Math.PI) / 180); if (r.drive >= r.need) maxSlope = d; else break; }
      // tipping backwards over the rear axle (CoM ahead of the rear axle by b, height h)
      const tip = rig.tipBack(m, com);
      return { m, b, h, L, fMotor, flat: at(0), maxSlope, frontShare: b / L, ...tip, original: rig.original() };
    },
  };
  return rig;
}
