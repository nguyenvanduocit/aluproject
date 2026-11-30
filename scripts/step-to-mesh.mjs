// Convert a STEP CAD file to a compact binary mesh for three.js (positions float32 mm + indices uint32 + per-mesh ranges).
// Usage: node scripts/step-to-mesh.mjs cad/DS5160SSG.stp public/models/ds5160.bin
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import occtimportjs from 'occt-import-js';
const [src, dst] = process.argv.slice(2);
const occt = await occtimportjs();
const res = occt.ReadStepFile(new Uint8Array(readFileSync(src)), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: 0.08, angularDeflection: 0.3 });
if (!res.success) throw new Error('STEP read failed');
const pos = [], idx = [], meshes = [];
let min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
for (const m of res.meshes) {
  const base = pos.length / 3;
  const p = m.attributes.position.array;
  for (let i = 0; i < p.length; i++) { pos.push(p[i]); const k = i % 3; min[k] = Math.min(min[k], p[i]); max[k] = Math.max(max[k], p[i]); }
  const start = idx.length;
  for (const i of m.index.array) idx.push(i + base);
  meshes.push({ name: m.name, color: m.color ?? null, start, count: idx.length - start });
}
const header = new TextEncoder().encode(JSON.stringify({ meshes, nPos: pos.length, nIdx: idx.length, min, max }));
const hlen = new Uint32Array([header.length]);
const pad = (4 - (header.length % 4)) % 4;
mkdirSync(dirname(dst), { recursive: true });
writeFileSync(dst, Buffer.concat([Buffer.from(hlen.buffer), Buffer.from(header), Buffer.alloc(pad), Buffer.from(new Float32Array(pos).buffer), Buffer.from(new Uint32Array(idx).buffer)]));
console.log({ meshes: meshes.map((m) => `${m.name} ${m.count / 3} tris ${JSON.stringify(m.color)}`), tris: idx.length / 3, min, max, bytes: 4 + header.length + pad + pos.length * 4 + idx.length * 4 });
