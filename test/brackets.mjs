// Every 2020 corner bracket must sit with BOTH legs flat against a 2020 profile face (and not inside one).
import * as THREE from 'three';
import { buildAssembly } from '../src/design/assembly.js';

export function checkBrackets() {
  const { parts } = buildAssembly();
  const boxes = parts.filter((p) => /Nhôm 2020/.test(p.name) && p.collider?.half).map((p) => ({ name: p.name, id: p.id, min: p.collider.pos.map((c, i) => c - p.collider.half[i]), max: p.collider.pos.map((c, i) => c + p.collider.half[i]) }));
  const inside = (b, q, e = 0.01) => q.every((v, i) => v > b.min[i] + e && v < b.max[i] - e);
  const onFace = (b, q) => q.every((v, i) => v >= b.min[i] - 0.3 && v <= b.max[i] + 0.3);
  const bad = [];
  for (const p of parts.filter((x) => x.hardware && x.obj.userData.bom === 'Ke góc nhôm đúc 2020')) {
    p.obj.updateMatrixWorld(true);
    const br = p.obj.userData.bom && p.obj.children.length && p.obj.children[0].userData.bom ? p.obj.children[0] : p.obj;
    const M = br.matrixWorld;
    const res = [];
    for (const [pt, n] of [[[10, 0, 0], [0, -1, 0]], [[0, 10, 0], [-1, 0, 0]]]) {
      const P = new THREE.Vector3(...pt).applyMatrix4(M);
      const N = new THREE.Vector3(...n).transformDirection(M);
      const into = P.clone().addScaledVector(N, 1).toArray();
      const out = P.clone().addScaledVector(N, -1).toArray();
      const hit = boxes.find((b) => onFace(b, P.toArray()) && inside(b, into) && !boxes.some((c) => inside(c, out)));
      res.push(hit ? hit.id : `KHÔNG ÁP (${P.toArray().map((v) => v.toFixed(1)).join(', ')})`);
    }
    if (res.some((r) => r.startsWith('KHÔNG'))) bad.push(`${p.id} @ ${p.obj.position.toArray().map((v) => v.toFixed(0)).join(',')}: ${res.join(' | ')}`);
  }
  return { total: parts.filter((x) => x.obj.userData.bom === 'Ke góc nhôm đúc 2020').length, bad };
}
if (import.meta.url === `file://${process.argv[1]}`) console.log(checkBrackets());
