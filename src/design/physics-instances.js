import { DynamicDrawUsage, InstancedMesh } from 'three';

// Repeat hardware geometry in one draw call per shape/material while each
// instance continues to use its own Rapier body's transform.
export function instancePhysicsMeshes(scene, renderables) {
  const groups = new Map();
  for (const root of renderables.values()) {
    root.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.geometry.parameters || Array.isArray(mesh.material)) return;
      const { geometry, material } = mesh;
      const key = JSON.stringify([geometry.type, geometry.parameters, material.id]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ root, mesh });
    });
  }

  const batches = [];
  const roots = new Set();
  for (const group of groups.values()) {
    if (group.length < 3) continue;
    const { geometry, material } = group[0].mesh;
    // Geometry parameters can survive transformations baked into the buffer.
    // Keep an individual draw whenever the actual vertex data differs.
    const members = group.filter(({ mesh }) => ['position', 'normal'].every((name) => {
      const a = geometry.getAttribute(name).array;
      const b = mesh.geometry.getAttribute(name).array;
      return a.length === b.length && a.every((value, index) => value === b[index]);
    }));
    if (members.length < 3) continue;
    const instances = new InstancedMesh(geometry, material, members.length);
    instances.instanceMatrix.setUsage(DynamicDrawUsage);
    instances.frustumCulled = false;
    for (const { root, mesh } of members) {
      roots.add(root);
      mesh.visible = false;
    }
    scene.add(instances);
    batches.push({ instances, members });
  }

  return function syncInstances() {
    for (const root of roots) root.updateMatrixWorld(true);
    for (const { instances, members } of batches) {
      let index = 0;
      for (const { root, mesh } of members) {
        if (root.visible) instances.setMatrixAt(index++, mesh.matrixWorld);
      }
      instances.count = index;
      instances.instanceMatrix.needsUpdate = true;
    }
  };
}
