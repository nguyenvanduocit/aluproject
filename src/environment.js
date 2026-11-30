import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { STATIC_GROUPS, PROP_GROUPS, AXLE_X, boxMesh } from './util.js';

/**
 * Test track: ground, perimeter walls, 10° ramp up to a platform and back down,
 * speed bumps, a curb, and pushable cardboard boxes. All with colliders.
 */
export function createEnvironment({ world, RAPIER, scene, sync }) {
  const colliders = { ground: [] };
  const fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());

  // ground
  const SIZE = 40;
  colliders.ground.push(world.createCollider(
    RAPIER.ColliderDesc.cuboid(SIZE, 0.5, SIZE).setTranslation(0, -0.5, 0).setFriction(0.9).setCollisionGroups(STATIC_GROUPS),
    fixed,
  ));
  const groundMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE * 2, SIZE * 2),
    new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 1 }),
  );
  groundMesh.rotation.x = -Math.PI / 2;
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);
  const grid = new THREE.GridHelper(SIZE * 2, SIZE * 2, 0x6b7280, 0x565e6b);
  grid.position.y = 0.002;
  scene.add(grid);

  // walls
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x374151 });
  const W = 15;
  for (const [hx, hz, x, z] of [[W, 0.15, 0, W], [W, 0.15, 0, -W], [0.15, W, W, 0], [0.15, W, -W, 0]]) {
    colliders.ground.push(world.createCollider(
      RAPIER.ColliderDesc.cuboid(hx, 0.4, hz).setTranslation(x, 0.4, z).setCollisionGroups(STATIC_GROUPS),
      fixed,
    ));
    scene.add(boxMesh(hx, 0.4, hz, wallMat, [x, 0.4, z]));
  }

  // ramp: up 10°, platform, down 10°
  const rampMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.9 });
  const deg = 10;
  const H = 0.35;
  const L = H / Math.tan((deg * Math.PI) / 180); // horizontal run
  const hw = 1.2; // half width
  const x0 = 5; // ramp centre x
  const z0 = 3; // ramp start z
  const platLen = 2;
  const wedge = (zStart, dir) => {
    const zEnd = zStart + dir * L;
    const pts = [
      [x0 - hw, 0, zStart], [x0 + hw, 0, zStart], [x0 - hw, 0, zEnd], [x0 + hw, 0, zEnd],
      [x0 - hw, H, zEnd], [x0 + hw, H, zEnd],
    ];
    colliders.ground.push(world.createCollider(
      RAPIER.ColliderDesc.convexHull(new Float32Array(pts.flat())).setFriction(0.9).setCollisionGroups(STATIC_GROUPS),
      fixed,
    ));
    const m = new THREE.Mesh(new ConvexGeometry(pts.map((p) => new THREE.Vector3(...p))), rampMat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  };
  wedge(z0, 1);
  const platZ = z0 + L + platLen / 2;
  colliders.ground.push(world.createCollider(
    RAPIER.ColliderDesc.cuboid(hw, H / 2, platLen / 2).setTranslation(x0, H / 2, platZ).setFriction(0.9).setCollisionGroups(STATIC_GROUPS),
    fixed,
  ));
  scene.add(boxMesh(hw, H / 2, platLen / 2, rampMat, [x0, H / 2, platZ]));
  wedge(z0 + 2 * L + platLen, -1);

  // speed bumps (half-buried capsules)
  const bumpMat = new THREE.MeshStandardMaterial({ color: 0xeab308 });
  for (const z of [4, 5.5]) {
    world.createCollider(
      RAPIER.ColliderDesc.capsule(1.5, 0.04).setRotation(AXLE_X).setTranslation(-4, 0, z).setCollisionGroups(STATIC_GROUPS),
      fixed,
    );
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 3, 4, 12), bumpMat);
    m.rotation.z = Math.PI / 2;
    m.position.set(-4, 0, z);
    m.castShadow = true;
    scene.add(m);
  }

  // curb (4 cm step)
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af });
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(2, 0.02, 1.5).setTranslation(-4, 0.02, -5).setFriction(0.9).setCollisionGroups(STATIC_GROUPS),
    fixed,
  );
  scene.add(boxMesh(2, 0.02, 1.5, curbMat, [-4, 0.02, -5]));

  // cardboard boxes (dynamic, pushable)
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 });
  for (let i = 0; i < 6; i++) {
    const s = 0.15 + (i % 3) * 0.05;
    const b = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(-2 + (i % 3) * 0.7, s + Math.floor(i / 3) * 0.5, 8),
    );
    world.createCollider(RAPIER.ColliderDesc.cuboid(s, s, s).setMass(1 + i * 0.3).setFriction(0.6).setCollisionGroups(PROP_GROUPS), b);
    scene.add(sync.add(b, boxMesh(s, s, s, boxMat)));
  }

  return { colliders, rampSlopeDeg: deg };
}
