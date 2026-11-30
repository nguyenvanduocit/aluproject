// Export all plate / profile drawings to ./drawings (SVG + DXF). Run: npm run drawings
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { buildAssembly } from '../src/design/assembly.js';
import { plateToSVG, plateToDXF } from '../src/design/drawings.js';
const dir = new URL('../drawings/', import.meta.url);
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
for (const def of buildAssembly().plates) {
  writeFileSync(new URL(`${def.id}.svg`, dir), plateToSVG(def));
  writeFileSync(new URL(`${def.id}.dxf`, dir), plateToDXF(def));
  console.log('drawings/' + def.id);
}
