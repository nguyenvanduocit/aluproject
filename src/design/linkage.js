// Steering linkage kinematics (top view, mm, module frame: x = left, z = forward).
// Kit steering arms are welded square to the stub axle → at straight-ahead each arm points along armDir·Z.
// Both tie rods share the servo-horn tip. Knuckle yaw θ (+ = left) is solved from the constant tie-rod length,
// so the simulated wheel angles are exactly what this linkage gives (no ideal-Ackermann assumption).
import { SPEC } from './spec.js';

export function createLinkage(S = SPEC) {
  const K = S.rack, SV = S.servo;
  const arm = K.armLen;
  const z0 = (K.armDir ?? -1) * arm;
  const eye = (side, th) => [side * K.kingpinX + z0 * Math.sin(th), z0 * Math.cos(th)];
  /** Horn tip for horn angle φ (horn points along hornDir·Z at φ = 0; tip x = R sin φ). */
  const tip = (phi) => [SV.hornR * Math.sin(phi), SV.shaftZ + SV.hornDir * SV.hornR * Math.cos(phi)];
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const rodLen = { 1: dist(eye(1, 0), tip(0)), '-1': dist(eye(-1, 0), tip(0)) };
  /** Knuckle angle of `side` for horn angle φ (bisection on the tie-rod length). */
  function knuckle(side, phi) {
    const t = tip(phi);
    const f = (th) => dist(eye(side, th), t) - rodLen[side];
    let lo = -1.3, hi = 1.3;
    let flo = f(lo);
    for (let i = 0; i < 50; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (Math.sign(fm) === Math.sign(flo)) { lo = mid; flo = fm; } else hi = mid;
    }
    return (lo + hi) / 2;
  }
  const angles = (phi) => ({ 1: knuckle(1, phi), '-1': knuckle(-1, phi) });
  // horn angle that gives the max steer (larger wheel angle = steerMaxDeg); the curve is symmetric, search φ < 0
  const maxA = (K.steerMaxDeg * Math.PI) / 180;
  let lo = -1.5, hi = 0;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    const a = angles(mid);
    if (Math.max(Math.abs(a[1]), Math.abs(a['-1'])) > maxA) lo = mid; else hi = mid;
  }
  const phiMax = -hi; // magnitude
  const m = angles(-phiMax);
  const phiLeft = (m[1] + m['-1']) > 0 ? -phiMax : phiMax; // horn angle for full LEFT lock
  const full = angles(phiLeft);
  const maxCentre = (full[1] + full['-1']) / 2;
  return { eye, tip, rodLen, knuckle, angles, phiMax, phiLeft, maxCentre };
}
