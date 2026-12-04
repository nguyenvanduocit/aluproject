import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildAssembly } from '../src/design/assembly.js';
import { createPartPhysics } from '../src/design/part-physics.js';

await RAPIER.init();
const { parts, connections } = buildAssembly();
const simulation = createPartPhysics(RAPIER, parts, connections);

try {
  const { bodies, links, renderables } = simulation;
  const position = (id) => new Vector3().copy(bodies.get(id).translation());
  const advance = (steps) => {
    for (let i = 0; i < steps; i++) simulation.step();
    simulation.syncTransforms();
  };
  const servoLabel = 'Servo → khay · M4';
  const servoMounts = connections.filter(({ label }) => label === servoLabel);
  const servoFasteners = () => links.status('servo').filter(({ label, active }) => label === servoLabel && active).length;
  const trayServoOffset = () => position('servo').sub(position('tray'));

  assert.equal(bodies.size, parts.filter((part) => !part.detailOnly).length);
  assert.equal(new Set([...bodies.values()].map((body) => body.handle)).size, bodies.size);
  assert(links.status().every(({ active }) => active));

  const barStart = position('bar');
  const initialOffset = trayServoOffset();
  const initialFrameSpan = position('cross190').distanceTo(position('cross-50'));
  advance(90);
  assert(position('bar').distanceTo(barStart) > 0.01, 'The free assembly must respond to gravity');
  assert(trayServoOffset().length() > 0.001);
  assert(Math.abs(initialOffset.length() - trayServoOffset().length()) < 0.001);
  assert(Math.abs(initialFrameSpan - position('cross190').distanceTo(position('cross-50'))) < 0.001);

  simulation.reset();
  bodies.get('bar').setBodyType(RAPIER.RigidBodyType.Fixed, true);
  assert.equal(servoFasteners(), 4);
  const [screw, nut] = servoMounts[0].requires;
  simulation.remove(screw);
  assert.equal(servoFasteners(), 3);
  assert(!renderables.get(screw).visible);
  advance(30);
  assert(trayServoOffset().distanceTo(initialOffset) < 0.001, 'Three remaining fasteners still retain the servo');

  simulation.reset(new Set([nut]));
  assert.equal(servoFasteners(), 3, 'An absent mating nut also opens one fastening position');
  simulation.reset();
  bodies.get('bar').setBodyType(RAPIER.RigidBodyType.Fixed, true);
  for (const connection of servoMounts) simulation.remove(connection.requires[0]);
  // The tie rods are a separate physical path back to the frame.
  simulation.remove(connections.find(({ label }) => label === 'Rotin → tay servo').requires[0]);
  assert.equal(servoFasteners(), 0);
  const startY = position('servo').y;
  advance(90);
  assert(startY - position('servo').y > 0.05, 'The released servo must fall through the tray opening');
  assert(position('bar').distanceTo(barStart) < 0.00001);
  simulation.reset();
  assert.equal(servoFasteners(), 4);
  assert(renderables.get(screw).visible);
  console.log(`PASS  ${bodies.size} independent bodies, assembled drop, missing screw/nut, servo release and reset`);
} finally {
  simulation.dispose();
}
