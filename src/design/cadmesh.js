// Load a binary mesh produced by scripts/step-to-mesh.mjs (exact manufacturer CAD, mm) into a three.js group.
// Browser only (fetch); in Node (tests) this is a no-op, the physics uses the collider box from spec.js.
import * as THREE from 'three';

export function loadCadMesh(url, target, materials = {}, fallback = null) {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  fetch(url).then((r) => r.arrayBuffer()).then((buf) => {
    const hl = new DataView(buf).getUint32(0, true);
    const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const off = 4 + hl + ((4 - (hl % 4)) % 4);
    const pos = new Float32Array(buf, off, h.nPos);
    const idx = new Uint32Array(buf, off + h.nPos * 4, h.nIdx);
    for (const m of h.meshes) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(new THREE.BufferAttribute(idx.slice(m.start, m.start + m.count), 1));
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, materials[m.name] ?? fallback ?? new THREE.MeshStandardMaterial({ color: 0x222222 }));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.part = target.userData.part;
      target.add(mesh);
    }
  });
}
