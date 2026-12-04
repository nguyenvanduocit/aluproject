import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { loadForma } from 'forma-3d';
import { Vector3 } from 'three';
import { buildAssembly } from '../src/design/assembly.js';
import { plateMass, plateMesh } from '../src/design/geom.js';
import { ALU_DENSITY } from '../src/design/spec.js';

const { plates } = buildAssembly();
const args = process.argv.slice(2);
const forWeb = args.includes('--web');
const ids = args.filter((arg) => arg !== '--web');
const selected = ids.length ? ids.map((id) => {
  const def = plates.find((plate) => plate.id === id);
  assert(def, `Unknown plate "${id}". Available: ${plates.map((plate) => plate.id).join(', ')}`);
  return def;
}) : plates;
const engine = await loadForma();
const dir = new URL(forWeb ? '../public/models/forma/' : '../forma-output/', import.meta.url);
await mkdir(dir, { recursive: true });
for (const def of selected) await exportPlate(def);
console.log(forWeb ? 'Exported to public/models/forma/' : 'Exported to forma-output/');

async function exportPlate(def) {
  const { id, outline, holes, cutouts = [], t, density = ALU_DENSITY } = def;
  const tuple = (values) => '(' + values.join(', ') + ')';

  // Forma's modelling plane is XY, with thickness along Z. Build in mm for the
  // geometry checks, then convert to metres for this version's GLB and STEP exporters.
  const diameters = new Set(holes.map(({ d }) => d));
  const source = [
    `plate = extrude2d([${outline.map(tuple).join(', ')}], 0, ${t})`,
    ...cutouts.map(({ u, v, w, h }) =>
      `  | cut(box(${w}, ${h}, ${t + 2}, at=${tuple([u, v, t / 2])}))`),
    ...Array.from(diameters, (diameter) => {
      const centers = holes.filter(({ d }) => d === diameter).map(({ u, v }) => tuple([u, v, t / 2]));
      return `  | cut(cyl(${diameter / 2}, ${t + 2}, segs=24), at=[${centers.join(', ')}])`;
    }),
    `section(plate, ${t / 2})`,
  ].join('\n');

  const expectedVolume = plateMass(def) / density;
  const geometry = plateMesh(def).geometry;
  const position = geometry.getAttribute('position');
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  let threeVolume = 0;
  for (let i = 0; i < position.count; i += 3) {
    a.fromBufferAttribute(position, i);
    b.fromBufferAttribute(position, i + 1);
    c.fromBufferAttribute(position, i + 2);
    threeVolume += a.dot(b.cross(c)) / 6;
  }
  threeVolume = Math.abs(threeVolume);
  geometry.dispose();

  const session = engine.createSession();
  try {
    const observation = session.eval(source, { strict: true });
    const solid = session.invariants('plate');
    assert(observation.ok && solid.watertight && solid.consistent_winding);
    assert.equal(solid.components, 1);
    assert.equal(solid.degenerate_faces, 0);
    assert.equal(solid.genus, holes.length + cutouts.length);
    assert(Math.abs(solid.volume - expectedVolume) / expectedVolume < 0.001,
      'Forma volume differs from the drawing by 0.1% or more');

    const exportSource = 'export_plate = plate | scale(0.001, 0.001, 0.001)';
    assert(session.eval(exportSource, { strict: true }).ok);
    const files = {
      ...(!forWeb && { [`${id}.forma`]: source + '\n' + exportSource + '\n' }),
      [`${id}.glb`]: session.exportBytes('glb', { part: 'export_plate' }),
      [`${id}.step`]: session.exportBytes('step', { part: 'export_plate' }),
      ...(!forWeb && { [`${id}.png`]: session.exportBytes('png', { part: 'plate' }) }),
    };
    await Promise.all(Object.entries(files).map(([name, data]) =>
      writeFile(new URL(name, dir), data)));

    console.log(observation.text.replace(/ \[[^\]]+ms\]/, ''));
    const compare = (triangles, volume) => ({
      triangles,
      volumeMm3: Number(volume.toFixed(2)),
      errorPct: Number((100 * Math.abs(volume - expectedVolume) / expectedVolume).toFixed(5)),
    });
    console.log(`${id} · Drawing volume: ${expectedVolume.toFixed(2)} mm³`);
    console.table({
      'Three.js': compare(position.count / 3, threeVolume),
      Forma: compare(solid.tris, solid.volume),
    });
  } finally {
    session.free();
  }
}
