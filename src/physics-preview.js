import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { buildAssembly } from './design/assembly.js';
import { createPartPhysics } from './design/part-physics.js';
import { instancePhysicsMeshes } from './design/physics-instances.js';

export async function createPhysicsPreview(renderer) {
  await RAPIER.init();
  const { parts, connections } = buildAssembly();
  const simulation = createPartPhysics(RAPIER, parts, connections);
  const { entities, renderables, bodies, links } = simulation;
  const removed = new Set();
  const get = (id) => document.getElementById(`physics-${id}`);
  const part = get('part');
  const hold = get('hold');
  const remove = get('remove');
  const run = get('run');
  const motion = get('motion');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9edf2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 2.3));
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(2, 4, 3);
  scene.add(key, new THREE.GridHelper(4, 40, 0x8b9bae, 0xb9c4d0), ...renderables.values());

  const syncInstances = instancePhysicsMeshes(scene, renderables);
  syncInstances();

  const camera = new THREE.PerspectiveCamera(40, 1, 0.001, 20);
  camera.position.set(0.8, 0.66, 0.85);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(0, 0.13, 0);
  controls.enableDamping = true;
  controls.update();
  const marker = new THREE.BoxHelper(new THREE.Group(), 0x2563eb);
  scene.add(marker);

  let running = false;
  let previous = null;
  let accumulator = 0;
  const maxFrameTime = 4 * simulation.timestep;
  const nowPosition = new THREE.Vector3();
  for (const [id, entity] of entities) part.add(new Option(entity.name + ` (${id})`, id));

  function updateSelection() {
    const body = bodies.get(part.value);
    remove.checked = !body.isEnabled();
    hold.checked = body.isFixed();
    hold.disabled = remove.checked;
    marker.visible = !remove.checked;
    if (marker.visible) marker.setFromObject(renderables.get(part.value));
    const distance = nowPosition.copy(body.translation()).distanceTo(entities.get(part.value).origin) * 1000;
    const text = remove.checked ? 'Đã tháo' : `Dịch chuyển ${distance.toFixed(1)} mm`;
    if (motion.textContent !== text) motion.textContent = text;
  }

  function updateConnections() {
    const all = links.status();
    const count = all.filter(({ active }) => active).length;
    const groups = new Map();
    for (const { label, active } of links.status(part.value)) {
      if (!groups.has(label)) groups.set(label, { active: 0, total: 0 });
      const group = groups.get(label);
      group.total++;
      group.active += Number(active);
    }
    get('status').textContent = `${entities.size} linh kiện · ${count}/${all.length} mối lắp hoạt động`;
    get('connections').textContent = [...groups].map(([label, group]) => `${label}: ${group.active}/${group.total}`).join('\n')
      || 'Không có mối lắp riêng để kiểm tra cho mục này';
  }

  function setRunning(value) {
    running = value;
    previous = null;
    accumulator = 0;
    run.textContent = running ? 'Tạm dừng' : 'Thả dưới trọng lực';
  }

  part.addEventListener('change', () => { updateSelection(); updateConnections(); });
  hold.addEventListener('change', () => {
    const body = bodies.get(part.value);
    body.setBodyType(hold.checked ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
    body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    updateSelection();
  });
  remove.addEventListener('change', () => {
    if (remove.checked) {
      removed.add(part.value);
      simulation.remove(part.value);
    } else {
      removed.delete(part.value);
      setRunning(false);
      simulation.reset(removed);
    }
    syncInstances();
    updateSelection();
    updateConnections();
  });
  run.addEventListener('click', () => setRunning(!running));
  get('reset').addEventListener('click', () => {
    setRunning(false);
    removed.clear();
    simulation.reset();
    syncInstances();
    updateSelection();
    updateConnections();
  });
  get('actions').disabled = false;
  updateConnections();
  updateSelection();

  return {
    controls,
    pause: () => setRunning(false),
    render() {
      if (running) {
        const now = performance.now();
        // Bound catch-up work so a slow frame cannot block the controls
        // with a burst of physics steps on the next frame.
        if (previous !== null) accumulator = Math.min(accumulator + (now - previous) / 1000, maxFrameTime);
        previous = now;
        if (accumulator >= simulation.timestep) {
          do {
            simulation.step();
            accumulator -= simulation.timestep;
          } while (accumulator >= simulation.timestep);
          simulation.syncTransforms();
          syncInstances();
          updateSelection();
        }
      }
      const aspect = renderer.domElement.clientWidth / renderer.domElement.clientHeight;
      if (camera.aspect !== aspect) {
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      }
      controls.update();
      renderer.render(scene, camera);
    },
  };
}
