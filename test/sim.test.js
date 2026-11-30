// Headless physics check: same rig/environment code as the browser, no rendering.
import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { MODULE } from '../src/robot.js';
import { createRig } from '../src/rig.js';
import { createEnvironment } from '../src/environment.js';
import { Sync, GRAVITY, v3, qrot } from '../src/util.js';

await RAPIER.init();
const DT = 1 / 240;

function setup({ load = 12, torque = 10, gyro = true, at = v3(0, 0, 0), mu = 0.9 } = {}) {
  const world = new RAPIER.World(v3(0, -GRAVITY, 0));
  world.timestep = DT;
  world.integrationParameters.numSolverIterations = 8;
  // stiff contacts (same as the browser): the default 30 Hz soft contact lets small parts sink through
  world.integrationParameters.contact_natural_frequency = 240;
  const ctx = { world, RAPIER, scene: new THREE.Group(), sync: new Sync() };
  const env = createEnvironment(ctx);
  for (const c of env.colliders.ground) c.setFriction(mu);
  const rig = createRig(ctx, at, load);
  const params = { stallTorque: torque, noLoadOmega: 1.5 / MODULE.wheelR, gyro, dt: DT };
  const run = (sec, input) => { for (let i = 0; i < Math.round(sec / DT); i++) rig.step(world, input, params, DT); };
  return { world, rig, run, s: rig.stroller.body, m: rig.mod.body };
}
const IDLE = { throttle: 0, steer: 0, brake: true };
const GO = { throttle: 1, steer: 0, brake: false };

let fail = 0;
const check = (name, ok, info = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ${info}`); if (!ok) fail++; };
const fmt = (p) => `(${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`;
const yawDeg = (b) => { const f = qrot(b.rotation(), v3(0, 0, 1)); return (Math.atan2(f.x, f.z) * 180) / Math.PI; };

// 1. settle: clamped assembly rests level on 2 drive wheels + 2 rear wheels
{
  const t = setup();
  t.run(2, IDLE);
  const p = t.s.translation();
  check('stroller level on module', Math.abs(p.y - 0.3) < 0.02 && Math.abs(t.rig.pitch()) < 0.02, `${fmt(p)} pitch=${((t.rig.pitch() * 180) / Math.PI).toFixed(2)}°`);
  const n = t.rig.mod.wheels.reduce((a, w) => a + w.normal, 0);
  const cap = t.rig.capability({ stallTorque: 10, mu: 0.9 });
  check('measured drive-wheel load matches static estimate', Math.abs(n - cap.flat.nF) / cap.flat.nF < 0.1,
    `measured ${n.toFixed(0)} N vs static ${cap.flat.nF.toFixed(0)} N (front share ${(cap.frontShare * 100).toFixed(0)}%, total ${cap.m.toFixed(1)} kg)`);
  const bom = t.rig.mod.bom.reduce((a, b) => a + b.massKg, 0);
  check('module mass', true, `${t.rig.mod.mass().toFixed(2)} kg (BOM ${bom.toFixed(2)} kg)`);
}
// 2. drive straight on flat
{
  const t = setup({ at: v3(2, 0, 0) });
  t.run(1, IDLE); t.run(5, GO);
  const v = t.rig.forwardSpeed();
  check('flat speed ~1.4 m/s', v > 1.2 && v < 1.6, `v=${v.toFixed(2)}`);
  check('goes straight (gyro)', Math.abs(t.s.translation().x - 2) < 0.15, `x drift=${(t.s.translation().x - 2).toFixed(3)} yaw=${yawDeg(t.s).toFixed(1)}°`);
  check('clamp holds (module stays under legs)', Math.abs(t.m.translation().z - (t.s.translation().z + 0.32)) < 0.01, fmt(t.m.translation()));
}
// 6. wall collision (clear lane x=2, wall at z=14.85)
{
  const t = setup({ at: v3(2, 0, 0) });
  t.run(14, GO);
  const front = t.m.translation().z + MODULE.wheelR;
  check('stops at the wall (tyre touches, does not pass)', front < 14.87 && front > 14.7, `tyre front z=${front.toFixed(3)}`);
}
// 7. traction limit: slippery surface + heavy load on the ramp -> wheels spin (front drive unloads uphill)
{
  const t = setup({ at: v3(5, 0, 2.3), load: 30, mu: 0.25 }); // start at the ramp foot (no run-up momentum)
  t.run(1, IDLE); t.run(12, GO);
  const cap = t.rig.capability({ stallTorque: 10, mu: 0.25 });
  check('μ=0.25 + 30 kg cannot climb 10° (predicted max slope < 10°)', t.s.translation().z < 5 && cap.maxSlope < 10,
    `stroller ${fmt(t.s.translation())} predicted ${cap.maxSlope}°`);
}
// 7b. steering linkage: kit arms square to the stub, horn tip ahead of the arm eyes
{
  const { createLinkage } = await import('../src/design/linkage.js');
  const LK = createLinkage();
  const a = LK.angles(LK.phiLeft), d = (x) => (x * 180) / Math.PI;
  check('servo horn swing within ±60°', d(LK.phiMax) < 60, `horn ±${d(LK.phiMax).toFixed(1)}° → wheels L ${d(a[1]).toFixed(1)}° / R ${d(a['-1']).toFixed(1)}°`);
  const z = LK.tip(0)[1];
  const { SPEC } = await import('../src/design/spec.js');
  // ground clearance: nothing in the middle of the module (between the wheels) hangs low; battery + controller ride on the tray
  const { buildAssembly } = await import('../src/design/assembly.js');
  const { parts } = buildAssembly();
  const THREE = await import('three');
  const low = parts.filter((p) => p.group === 'module' && !p.detailOnly).map((p) => ({ n: p.name, b: new THREE.Box3().setFromObject(p.obj) }))
    .filter((x) => !x.b.isEmpty() && Math.abs((x.b.min.x + x.b.max.x) / 2) < 150).map((x) => ({ n: x.n, y: x.b.min.y })).sort((x, y) => x.y - y.y)[0];
  const bat = parts.find((p) => p.id === 'battery'), ctl = parts.find((p) => p.id === 'controller');
  check('battery + controller sit on the tray (not hanging under it)', bat.collider.pos[1] > SPEC.y.railBot && ctl.collider.pos[1] > SPEC.y.railBot, `battery bottom ${bat.collider.pos[1] - bat.collider.half[1]} mm`);
  check('centre ground clearance ≥ 80 mm (real meshes)', low.y >= 80, `lowest in the middle: ${low.n} at ${low.y.toFixed(0)} mm`);
  // nothing on the module overlaps anything else on the module (battery, controller, servo, frame)
  const box = (p) => ({ min: p.collider.pos.map((v, i) => v - p.collider.half[i] + 0.5), max: p.collider.pos.map((v, i) => v + p.collider.half[i] - 0.5) });
  // every solid module part against every other (the servo body passes through its cut-out in the tray on purpose)
  const others = parts.filter((p) => p.collider && p.group === 'module');
  const allowed = (a, b) => [a.id, b.id].sort().join() === 'servo,tray';
  const hits = [];
  for (const [i, a] of others.entries()) for (const o of others.slice(i + 1)) {
    if (allowed(a, o)) continue;
    const A = box(a), B = box(o);
    if ([0, 1, 2].every((i) => A.min[i] < B.max[i] && B.min[i] < A.max[i])) hits.push(`${a.name} ↔ ${o.name}`);
  }
  const lb = parts.find((p) => p.id === 'lbracket1'), lbBox = new THREE.Box3().setFromObject(lb.obj);
  const bolt = parts.find((p) => p.boltX);
  check('leg L bracket and its M5 bolt sit on the cross bar (no overhang)', lbBox.max.x <= SPEC.bar.len / 2 && bolt.boltX < SPEC.bar.len / 2 - 10,
    `bracket to x ${lbBox.max.x.toFixed(1)}, bolt x ${bolt.boltX}, bar end x ${SPEC.bar.len / 2}`);
  check('no two module parts overlap (frame, tray, battery, controller, servo)', hits.length === 0, hits.join('; '));
  check('Ackermann: inner wheel turns more', a[1] > a['-1'] + 0.03, `L ${d(a[1]).toFixed(1)}° R ${d(a['-1']).toFixed(1)}°`);
}
// 7b2. fit on the real stroller: no clash with the basket / footrest, level, harder to tip back than before
{
  const { clashes, pitchChange } = await import('./fit.mjs');
  const c = clashes();
  check('module clears the stroller basket and footrest', c.length === 0, c.join('; '));
  check('stroller sits level (same height as on its casters)', Math.abs(pitchChange()) < 0.5, `pitch change ${pitchChange().toFixed(2)}°`);
  const t = setup({ load: 12 });
  t.run(1, IDLE);
  const cap = t.rig.capability({ stallTorque: 10, mu: 0.9 }), o = cap.original;
  check('module makes tipping back harder (CoM moves forward)', cap.tipBackSlope > o.tipBackSlope && cap.bagMax > o.bagMax,
    `front lifts at ${cap.tipBackSlope.toFixed(0)}° slope (was ${o.tipBackSlope.toFixed(0)}°), bag on handle ${cap.bagMax.toFixed(1)} kg (was ${o.bagMax.toFixed(1)} kg), accel ${cap.frontLiftAccel.toFixed(1)} m/s² (was ${o.frontLiftAccel.toFixed(1)})`);
}
// 7c. every 2020 corner bracket sits with both legs flat on a profile face
{
  const { checkBrackets } = await import('./brackets.mjs');
  const r = checkBrackets();
  check('all corner brackets seated on 2020 faces', r.bad.length === 0, `${r.total - r.bad.length}/${r.total} ${r.bad.join('; ')}`);
}
// 8. knuckle geometry: kit stub tied on the motor axle by U-bolts, clear of the kingpin ears and the motor
{
  const { SPEC } = await import('../src/design/spec.js');
  const K = SPEC.rack, H = SPEC.hub, UB = SPEC.axleUBolt;
  const axleIn = K.hubX - H.shellHalfW, axleEnd = axleIn - H.axleOut, stubEnd = axleIn - UB.gap;
  check('kit stub lies on the motor axle', Math.abs(K.tubeY - (SPEC.y.axle + H.axleD / 2 + K.stubD / 2)) < 0.01, `stub centre ${K.tubeY}, axle centre ${SPEC.y.axle}`);
  check('motor axle end clears the lower kingpin ear', axleEnd > K.kingpinX + 22 + 3, `axle end x ${axleEnd}, ear tip x ${K.kingpinX + 22}`);
  const ubIn = (axleEnd + stubEnd) / 2 - UB.pitchX / 2 - UB.d / 2, ubOut = (axleEnd + stubEnd) / 2 + UB.pitchX / 2 + UB.d / 2;
  check('both U-bolts sit where stub and axle overlap', ubIn > axleEnd + 3 && ubOut < stubEnd - 3 && UB.inner >= Math.max(K.stubD, H.axleD) + 2,
    `U-bolts x ${ubIn}–${ubOut}, overlap ${axleEnd}–${stubEnd}, U width ${UB.inner} for Ø${K.stubD}/Ø${H.axleD}, scrub ${K.hubX - K.kingpinX} mm`);
  const t = setup();
  t.run(2, IDLE);
  const m = t.rig.mod, w = m.wheels[0], kn = m.knuckles.find((k) => k.side === w.side);
  const exp = (SPEC.y.axle - K.tubeY) / 1000;
  const dy = w.body.translation().y - kn.body.translation().y;
  check('wheel stays on its axle under load', Math.abs(dy - exp) < 0.003, `Δy ${(dy * 1000).toFixed(1)} mm (design ${(exp * 1000).toFixed(0)})`);
}
{
  const t = setup();
  t.run(2, IDLE);
  const p = t.s.translation();
  check('stroller level, frame rigid under legs', Math.abs(p.y - 0.3) < 0.02 && Math.abs(t.rig.pitch()) < 0.02, `${fmt(p)} module ${(t.rig.mod.mass()).toFixed(1)} kg`);
}
{
  const t = setup({ at: v3(2, 0, 0) });
  t.run(1, IDLE); t.run(5, GO);
  const v = t.rig.forwardSpeed();
  check('straight line', v > 1.2 && Math.abs(t.s.translation().x - 2) < 0.15, `v=${v.toFixed(2)} drift=${(t.s.translation().x - 2).toFixed(3)}`);
}
{
  const t = setup({ at: v3(2, 0, 0) });
  t.run(1, IDLE);
  const start = t.s.translation();
  let minX = 1e9, maxX = -1e9;
  for (let i = 0; i < 10 * 240; i++) {
    t.run(DT, { throttle: 0.5, steer: 1, brake: false });
    const q = t.s.translation(); minX = Math.min(minX, q.x); maxX = Math.max(maxX, q.x);
  }
  const kn = t.rig.mod.knuckles;
  const ks = kn.map((k) => (k.target * 180) / Math.PI);
  const inner = (kn.find((k) => k.side > 0).target * 180) / Math.PI; // left wheel is inner in a left turn
  const outer = (kn.find((k) => k.side < 0).target * 180) / Math.PI;
  const diam = maxX - minX;
  check('full-lock circle', diam > 1.2 && diam < 3.2, `circle Ø≈${diam.toFixed(2)} m (stroller centre), wheel targets L/R ${ks.map((x) => x.toFixed(1)).join(' / ')}°`);
  check('linkage gives partial Ackermann — inner (left) wheel steers more than outer', inner > outer + 2 && inner <= 35.5, `inner ${inner.toFixed(1)}° / outer ${outer.toFixed(1)}°`);
  const ang = (t.rig.steerAngle() * 180) / Math.PI;
  check('servo holds the steering angle while driving', ang > 20, `mean knuckle angle ${ang.toFixed(1)}°`);
  check('upright', qrot(t.s.rotation(), v3(0, 1, 0)).y > 0.97);
}
{
  const t = setup({ at: v3(5, 0, 0) });
  t.run(1, IDLE); t.run(12, GO);
  check('climbs 10° ramp', t.s.translation().z > 9, fmt(t.s.translation()));
}
{
  const t = setup({ at: v3(-4, 0, 0) });
  t.run(1, IDLE); t.run(7, GO);
  check('crosses speed bumps', t.s.translation().z > 7, fmt(t.s.translation()));
}
console.log(fail ? `\n${fail} FAILED` : '\nALL PASS');
process.exit(fail ? 1 : 0);
