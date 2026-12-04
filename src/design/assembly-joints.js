import { Vector3 } from 'three';

const identity = { x: 0, y: 0, z: 0, w: 1 };
const assemblyGroup = 1 << 1;

export function createAssemblyJoints(RAPIER, world, connections, entities, bodies) {
  const joints = new Map();
  let componentByBody = new Map();
  let active = [];
  const isPresent = (id) => bodies.get(id)?.isEnabled() === true;
  const isActive = (c) => c.aligned !== false && isPresent(c.a) && isPresent(c.b) &&
    (c.requires ?? []).every(isPresent);
  const offset = (point, id) => point.clone().sub(entities.get(id).origin);

  function makeJoint(c) {
    const point = c.anchor
      ? new Vector3(...c.anchor).multiplyScalar(0.001)
      : entities.get(c.a).origin.clone().lerp(entities.get(c.b).origin, 0.5);
    const a = offset(point, c.a), b = offset(point, c.b);
    let data;
    if (c.kind === 'revolute') data = RAPIER.JointData.revolute(a, b, new Vector3(...c.axis));
    else if (c.kind === 'spherical') data = RAPIER.JointData.spherical(a, b);
    else data = RAPIER.JointData.fixed(a, identity, b, identity);

    const joint = world.createImpulseJoint(data, bodies.get(c.a), bodies.get(c.b), true);
    joint.setContactsEnabled(false);
    if (c.limits) joint.setLimits(...c.limits);
    return joint;
  }

  function refresh() {
    active = connections.filter(isActive);
    // Parallel fasteners count individually, but a clamped pair needs only
    // one fixed constraint while at least one fastening position is active.
    const wanted = new Map();
    const neighbors = new Map();
    for (const c of active) {
      const key = JSON.stringify([c.kind, ...[c.a, c.b].sort()]);
      wanted.set(key, c);
      if (!neighbors.has(c.a)) neighbors.set(c.a, []);
      if (!neighbors.has(c.b)) neighbors.set(c.b, []);
      neighbors.get(c.a).push(c.b);
      neighbors.get(c.b).push(c.a);
    }

    for (const [key, joint] of joints) {
      if (wanted.has(key)) continue;
      world.removeImpulseJoint(joint, true);
      joints.delete(key);
    }
    for (const [key, c] of wanted) {
      if (!joints.has(key)) joints.set(key, makeJoint(c));
    }

    // Hulls fill recesses, slots and mounting holes. Exclude internal contact
    // within each connected assembly so those overlaps cannot preload joints.
    // Loose parts and separate assemblies still collide with one another.
    componentByBody = new Map();
    let largest = [];
    for (const [id, body] of bodies) {
      if (componentByBody.has(body.handle)) continue;
      const queue = [id];
      componentByBody.set(body.handle, id);
      for (const current of queue) {
        for (const next of neighbors.get(current) ?? []) {
          const handle = bodies.get(next).handle;
          if (componentByBody.has(handle)) continue;
          componentByBody.set(handle, id);
          queue.push(next);
        }
      }
      if (queue.length > largest.length) largest = queue;
    }

    // Reject internal pairs of the main assembly in Rapier. The hook is only
    // needed for smaller islands, such as a released servo and its horn.
    const mainAssembly = new Set(largest.length > 1 ? largest : []);
    for (const [id, body] of bodies) {
      const inAssembly = mainAssembly.has(id);
      for (let i = 0; i < body.numColliders(); i++) {
        const collider = body.collider(i);
        const groups = inAssembly ? (assemblyGroup << 16) | (0xffff ^ assemblyGroup) : 0x0001ffff;
        collider.setCollisionGroups(groups);
        collider.setActiveHooks(inAssembly ? RAPIER.ActiveHooks.NONE : RAPIER.ActiveHooks.FILTER_CONTACT_PAIRS);
      }
    }
  }

  return {
    refresh,
    status(id) {
      return connections.filter((c) => !c.hardware && (!id || c.a === id || c.b === id || c.requires?.includes(id)))
        .map((c) => ({ label: c.label, active: isActive(c) }));
    },
    hooks: {
      filterContactPair(_c1, _c2, a, b) {
        const first = componentByBody.get(a);
        return first !== undefined && first === componentByBody.get(b)
          ? null
          : RAPIER.SolverFlags.COMPUTE_IMPULSE;
      },
      filterIntersectionPair: () => true,
    },
  };
}
