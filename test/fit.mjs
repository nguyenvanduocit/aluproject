// Fit of the drive module on the real stroller: clashes with the stroller's keep-out volumes, level, tip-back.
import { buildAssembly } from '../src/design/assembly.js';
import { strollerKeepOut } from '../src/design/strollerModel.js';
import { SPEC } from '../src/design/spec.js';

export function clashes() {
  const { parts } = buildAssembly();
  const out = [];
  for (const ko of strollerKeepOut()) {
    for (const p of parts.filter((x) => x.collider?.half && x.group !== 'stroller')) {
      const c = p.collider;
      const min = c.pos.map((v, i) => v - c.half[i]), max = c.pos.map((v, i) => v + c.half[i]);
      const ov = [0, 1, 2].map((i) => Math.min(max[i], ko.max[i]) - Math.max(min[i], ko.min[i]));
      if (ov.every((o) => o > 0)) out.push(`${p.name} ↔ ${ko.name} (chồng ${ov.map((o) => o.toFixed(0)).join('×')} mm)`);
    }
  }
  return out;
}
/** Pitch of the stroller with the module vs. with its original casters (deg, + = nose up / leaning back). */
export function pitchChange() {
  const T = SPEC.stroller;
  return (Math.atan2(SPEC.legBottomY - T.casterH, -T.rearAxleZ) * 180) / Math.PI;
}
if (import.meta.url === `file://${process.argv[1]}`) console.log({ clashes: clashes(), pitch: pitchChange() });
