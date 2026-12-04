import * as THREE from 'three';
import { createAssemblyJoints } from './assembly-joints.js';

const MM = 0.001;
const STEP = 1 / 120;

// Use a ring of four boxes around the servo opening. A convex hull would
// close the opening and start the released servo inside the tray collider.
function trayColliders(RAPIER, part, bounds, center) {
  const cutout = part.drawing.cutouts[0];
  const x0 = part.obj.position.x + cutout.u - cutout.w / 2;
  const x1 = x0 + cutout.w;
  const z0 = part.obj.position.z + cutout.v - cutout.h / 2;
  const z1 = z0 + cutout.h;
  const { min, max } = bounds;
  return [
    [min.x, x0, min.z, max.z],
    [x1, max.x, min.z, max.z],
    [x0, x1, min.z, z0],
    [x0, x1, z1, max.z],
  ].map(([left, right, back, front]) => RAPIER.ColliderDesc
    .cuboid((right - left) * MM / 2, (max.y - min.y) * MM / 2, (front - back) * MM / 2)
    .setTranslation(((left + right) / 2 - center.x) * MM, 0, ((back + front) / 2 - center.z) * MM));
}

// The render and rigid-body components share entity IDs. The simulation uses
// metres, while the source transforms and geometry use millimetres.
export function createPartPhysics(RAPIER, parts, connections) {
  const entities = new Map();
  const renderables = new Map();
  const bodies = new Map();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  world.timestep = STEP;
  world.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.05, 5).setTranslation(0, -0.05, 0));
  const point = new THREE.Vector3();

  for (const part of parts) {
    if (part.detailOnly) continue;
    const { id, obj } = part;
    obj.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(obj);
    const center = bounds.isEmpty() ? new THREE.Vector3(...part.collider.pos) : bounds.getCenter(new THREE.Vector3());
    const meshColliders = [];
    if (id === 'tray') meshColliders.push(...trayColliders(RAPIER, part, bounds, center));
    else if (id !== 'servo') obj.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const position = mesh.geometry.getAttribute('position');
      const vertices = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).sub(center).multiplyScalar(MM);
        point.toArray(vertices, i * 3);
      }
      const hull = RAPIER.ColliderDesc.convexHull(vertices);
      if (hull) meshColliders.push(hull);
    });
    // The manufacturer servo mesh loads asynchronously. Its specified body
    // envelope gives it the same physics regardless of visual load timing.
    if (!meshColliders.length || id === 'servo') {
      const half = bounds.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const dims = part.collider?.half ?? half.toArray();
      const [x, y, z] = dims.map((n) => Math.max(n * MM, 0.0005));
      meshColliders.splice(0, meshColliders.length, RAPIER.ColliderDesc.cuboid(x, y, z));
      if (part.collider) {
        const offset = new THREE.Vector3(...part.collider.pos).sub(center).multiplyScalar(MM);
        meshColliders[0].setTranslation(offset.x, offset.y, offset.z);
      }
    }

    const origin = center.clone().multiplyScalar(MM);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(origin.x, origin.y, origin.z).setCcdEnabled(true).setAdditionalSolverIterations(12));
    const mass = Math.max(part.massKg ?? 0, 0.001);
    for (const desc of meshColliders) {
      world.createCollider(desc.setMass(mass / meshColliders.length).setFriction(0.5), body);
    }
    entities.set(id, { name: part.name, origin });
    bodies.set(id, body);

    const root = new THREE.Group();
    root.scale.setScalar(MM);
    obj.position.sub(center);
    root.add(obj);
    renderables.set(id, root);
  }

  const links = createAssemblyJoints(RAPIER, world, connections, entities, bodies);
  links.refresh();

  function syncTransforms() {
    for (const [id, body] of bodies) {
      const root = renderables.get(id);
      root.position.copy(body.translation());
      root.quaternion.copy(body.rotation());
      root.visible = body.isEnabled();
    }
  }

  function reset(removed = new Set()) {
    for (const [id, body] of bodies) {
      body.setEnabled(!removed.has(id));
      body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
      body.setTranslation(entities.get(id).origin, true);
      body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
      body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
    links.refresh();
    syncTransforms();
  }

  function remove(id) {
    bodies.get(id).setEnabled(false);
    links.refresh();
    for (const body of bodies.values()) body.wakeUp();
    syncTransforms();
  }

  syncTransforms();
  return {
    entities, renderables, bodies, links, remove, reset, syncTransforms, timestep: STEP,
    step: () => world.step(undefined, links.hooks),
    dispose: () => world.free(),
  };
}
