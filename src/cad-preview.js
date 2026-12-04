import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { plateToDXF } from './design/drawings.js';

export function createCadPreview(renderer, plates, download) {
  const part = document.getElementById('cad-part');
  const status = document.getElementById('cad-status');
  const size = document.getElementById('cad-size');
  const step = document.getElementById('cad-step');
  const note = document.getElementById('cad-note');
  const loader = new GLTFLoader();
  const models = new Map();
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9edf2);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x64748b, 2.6));
  const key = new THREE.DirectionalLight(0xffffff, 2);
  key.position.set(2, 4, 3);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(37, 1, 0.001, 10);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  let model;
  let request = 0;
  const asset = (id, ext) => `${import.meta.env.BASE_URL}models/forma/${id}.${ext}`;

  for (const def of plates) part.add(new Option(def.name, def.id));
  part.addEventListener('change', show);
  document.getElementById('cad-dxf').addEventListener('click', () => {
    const def = plates[part.selectedIndex];
    download(`${def.id}.dxf`, plateToDXF(def), 'application/dxf');
  });

  async function show() {
    const revision = ++request;
    const def = plates[part.selectedIndex];
    step.href = asset(def.id, 'step');
    step.download = `${def.id}.step`;
    note.textContent = def.note ?? '';
    size.textContent = '';
    status.textContent = 'Đang tải model…';
    if (model) scene.remove(model);
    model = null;
    try {
      if (!models.has(def.id)) {
        models.set(def.id, loader.loadAsync(asset(def.id, 'glb')).catch((error) => {
          models.delete(def.id);
          throw error;
        }));
      }
      const { scene: object } = await models.get(def.id);
      if (revision !== request) return;
      model = object;
      scene.add(model);
      const bounds = new THREE.Box3().setFromObject(model);
      const dimensions = bounds.getSize(new THREE.Vector3());
      const { x, y, z } = dimensions;
      const mm = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
      size.textContent = `${[x, z, y].map((m) => mm.format(m * 1000)).join(' × ')} mm`;
      const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
      controls.target.copy(bounds.getCenter(new THREE.Vector3()));
      const aspect = renderer.domElement.clientWidth / renderer.domElement.clientHeight;
      const distance = radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.min(aspect, 1);
      camera.position.copy(controls.target).addScaledVector(new THREE.Vector3(0.65, 1, 1).normalize(), distance);
      controls.update();
      status.textContent = '';
    } catch {
      if (revision === request) status.textContent = 'Không tải được model Forma. Mở lại tab sau khi tải lại trang.';
    }
  }

  show();
  return {
    controls,
    render() {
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
