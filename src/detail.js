import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { strollerBodyMesh, rearWheelMesh } from './design/strollerModel.js';
import { buildAssembly, billOfMaterials } from './design/assembly.js';
import { SPEC } from './design/spec.js';
import { createLinkage } from './design/linkage.js';
import { createCadPreview } from './cad-preview.js';
import { poseTieRod } from './design/geom.js';

// ---------------------------------------------------------------- scene (units: mm)
const view = document.getElementById('view');
const renderer = new THREE.WebGLRenderer({ antialias: true });
let physicsActive = false;
renderer.shadowMap.enabled = true;
renderer.localClippingEnabled = true;
view.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.position = 'absolute';
labelRenderer.domElement.style.top = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
view.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe9edf2);
scene.add(new THREE.HemisphereLight(0xffffff, 0x9ca3af, 1.4));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(400, 800, 500);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -500, right: 500, top: 500, bottom: -500, near: 10, far: 2000 });
scene.add(sun);
const fill = new THREE.DirectionalLight(0xffffff, 0.8);
fill.position.set(-500, 300, -400);
scene.add(fill);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), new THREE.ShadowMaterial({ opacity: 0.18 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(40, 1, 5, 10000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

function resize() {
  const w = view.clientWidth, h = view.clientHeight;
  // Keep the simulation viewport responsive on large or high-DPI displays.
  // CSS sizing and pointer coordinates still use the full viewport.
  const pixelRatio = physicsActive
    ? Math.min(devicePixelRatio, Math.sqrt(720_000 / (w * h)))
    : Math.min(devicePixelRatio, 2);
  if (renderer.getPixelRatio() !== pixelRatio) renderer.setPixelRatio(pixelRatio);
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- assembly
const { parts, plates } = buildAssembly();
for (const p of parts) {
  p.base = p.obj.position.clone();
  p.baseQ = p.obj.quaternion.clone();
  p.obj.traverse((o) => { o.userData.part = p; if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(p.obj);
}

// the real stroller (Joie Litetrax 4 class, frame A, mm), view only — to check the fit
const strollerCar = new THREE.Group();
strollerCar.add(strollerBodyMesh());
{
  const T = SPEC.stroller;
  for (const sx of [-1, 1]) {
    const w = rearWheelMesh();
    w.position.set((sx * T.rearTrack) / 2, T.rearWheelD / 2, T.rearAxleZ);
    strollerCar.add(w);
  }
}
strollerCar.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
scene.add(strollerCar);

const GROUP_TITLE = { stroller: 'Phần gắn vào xe đẩy', module: 'Khung module (bắt cứng dưới thanh kẹp) + servo lái', knuckle: 'Cam lái + bát trục hàn (quay quanh chốt M10)', wheel: 'Motor bánh' };

// ---------------------------------------------------------------- explode / visibility / section
const state = { explode: 0, hw: true, str: true, mod: true, wh: true, cut: false, car: false, steer: 0 };

// ---------------------------------------------------------------- steering preview (servo horn → tie rods → knuckles)
const LK = createLinkage();
const UP = new THREE.Vector3(0, 1, 0);
const steerReadout = document.getElementById('steer-val');
/** Pose every steering part for horn angle φ: sets p.pose (position without explode) and the rotation. */
function poseSteering() {
  const phi = state.steer * LK.phiLeft; // +1 = full left lock
  const ang = LK.angles(phi);
  const K = SPEC.rack, SV = SPEC.servo;
  const rot = (p, pivot, a) => {
    const q = new THREE.Quaternion().setFromAxisAngle(UP, a);
    p.pose = p.base.clone().sub(pivot).applyQuaternion(q).add(pivot);
    p.obj.quaternion.copy(q).multiply(p.baseQ);
  };
  const shaft = new THREE.Vector3(0, 0, SV.shaftZ);
  for (const p of parts) {
    p.pose = p.base;
    if (p.dynamic === 'horn' || p.dynamic === 'hornbolt') { rot(p, shaft, SV.hornDir * phi); continue; }
    const onKnuckle = p.group === 'knuckle' || p.parent === 'knuckle';
    if (!onKnuckle) continue;
    const side = p.side ?? Math.sign(p.base.x);
    rot(p, new THREE.Vector3(side * K.kingpinX, 0, 0), ang[side]);
  }
  const [tx, tz] = LK.tip(phi);
  for (const tr of parts.filter((x) => x.dynamic === 'tierod')) {
    const kn = parts.find((x) => x.pivot && x.side === tr.side);
    const [ex, ez] = LK.eye(tr.side, ang[tr.side]);
    poseTieRod(tr.obj, new THREE.Vector3(tx, tr.rackEnd[1], tz), new THREE.Vector3(ex, kn.eye[1], ez));
    tr.pose = tr.obj.position.clone();
  }
  const d = (x) => ((x * 180) / Math.PI).toFixed(1);
  if (steerReadout) steerReadout.textContent = `tay servo ${d(phi)}° · bánh trái ${d(ang[1])}° · bánh phải ${d(ang['-1'])}°`;
}
const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0); // keep z < 0 half → see the axle clamp bores
function apply() {
  poseSteering();
  for (const p of parts) {
    p.obj.position.copy(p.pose ?? p.base).addScaledVector(new THREE.Vector3(...p.explode), state.explode);
    const groupOn = p.group === 'stroller' ? state.str : p.group === 'wheel' ? state.wh : state.mod;
    p.obj.visible = groupOn && (state.hw || !p.hardware);
  }
  strollerCar.visible = state.car;
  renderer.clippingPlanes = state.cut ? [cutPlane] : [];
}
const bind = (id, key, isRange = false) => {
  const el = document.getElementById(id);
  el.addEventListener('input', () => { state[key] = isRange ? parseFloat(el.value) : el.checked; apply(); });
};
bind('explode', 'explode', true);
bind('t-hw', 'hw');
bind('t-str', 'str');
bind('t-mod', 'mod');
bind('t-wh', 'wh');
bind('t-cut', 'cut');
bind('t-car', 'car');
bind('steer', 'steer', true);
document.getElementById('steer-0').addEventListener('click', () => { document.getElementById('steer').value = 0; state.steer = 0; apply(); });
apply();

// ---------------------------------------------------------------- camera presets
const Y = SPEC.y;
const VIEWS = {
  iso: { pos: [620, 520, 760], tgt: [0, 150, 0] },
  front: { pos: [0, 160, 900], tgt: [0, 150, 0] },
  side: { pos: [900, 160, 0], tgt: [0, 150, 0] },
  top: { pos: [0, 1000, 1], tgt: [0, 150, 0] },
  clamp: { pos: [SPEC.legSpacing / 2 + 160, 290, 180], tgt: [SPEC.legSpacing / 2, Y.barTop + 15, 0] },
  axle: { pos: [SPEC.rack.kingpinX + 10, Y.axle - 30, -230], tgt: [SPEC.rack.kingpinX + 55, Y.axle + 15, 0] },
  knuckle: { pos: [SPEC.rack.kingpinX + 120, 260, -260], tgt: [SPEC.rack.kingpinX, SPEC.rack.tubeY, -20] },
  servo: { pos: [150, 40, -260], tgt: [0, 125, 40] },
  car: { pos: [2300, 900, 900], tgt: [0, 450, -350], car: true },
};
function setView(name) {
  const v = VIEWS[name];
  camera.position.set(...v.pos);
  controls.target.set(...v.tgt);
  controls.update();
  if (v.car && !state.car) { state.car = true; document.getElementById('t-car').checked = true; apply(); }
  document.querySelectorAll('[data-v]').forEach((b) => b.classList.toggle('on', b.dataset.v === name));
}
document.querySelectorAll('[data-v]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.v)));
setView('iso');

// ---------------------------------------------------------------- selection + info
const infoEl = document.getElementById('info');
let selected = null;
const highlight = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.5 });
const label = new CSS2DObject(Object.assign(document.createElement('div'), { className: 'label3d' }));
scene.add(label);
label.visible = false;

function select(p) {
  if (selected) selected.obj.traverse((o) => { if (o.isMesh && o.userData.origMat) { o.material = o.userData.origMat; delete o.userData.origMat; } });
  selected = p;
  document.querySelectorAll('.item').forEach((el) => el.classList.toggle('sel', el.dataset.id === p?.id));
  if (!p) { infoEl.innerHTML = '<span class="muted">Bấm vào một chi tiết (trên hình hoặc trong danh sách) để xem thông tin.</span>'; label.visible = false; return; }
  p.obj.traverse((o) => { if (o.isMesh) { o.userData.origMat = o.material; o.material = highlight; } });
  const i = p.info ?? {};
  infoEl.innerHTML = `<div class="name">${p.name}</div>
    <div class="muted">${GROUP_TITLE[p.group] ?? ''}${p.massKg ? ` · ${(p.massKg * 1000).toFixed(0)} g` : ''}</div>
    ${i.material ? `<div>Vật liệu: ${i.material}</div>` : ''}${i.dims ? `<div>Kích thước: ${i.dims}</div>` : ''}
    ${i.note ? `<div class="muted">${i.note}</div>` : ''}${p.drawing ? '<div class="muted">Có model và file DXF ở tab CAD.</div>' : ''}`;
  const box = new THREE.Box3().setFromObject(p.obj);
  box.getCenter(label.position);
  label.position.y = box.max.y + 8;
  label.element.textContent = p.name;
  label.visible = true;
}
select(null);

const ray = new THREE.Raycaster();
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!controls.enabled || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
  const hits = ray.intersectObjects(parts.filter((p) => p.obj.visible).map((p) => p.obj), true)
    .filter((h) => !state.cut || h.point.z <= 0.5);
  select(hits[0]?.object.userData.part ?? null);
});

// ---------------------------------------------------------------- side panel: parts list
const partsTab = document.getElementById('tab-parts');
{
  const html = [];
  for (const g of Object.keys(GROUP_TITLE)) {
    html.push(`<div class="grp">${GROUP_TITLE[g]}</div>`);
    for (const p of parts.filter((x) => x.group === g && !x.hardware)) {
      html.push(`<div class="item" data-id="${p.id}"><span>${p.name}</span><span class="m">${p.massKg ? (p.massKg * 1000).toFixed(0) + ' g' : ''}</span></div>`);
    }
    const hwCount = parts.filter((x) => x.group === g && x.hardware).length;
    if (hwCount) html.push(`<div class="muted" style="padding:2px 6px">+ ${hwCount} ốc vít / con trượt / ke (xem tab Vật tư)</div>`);
  }
  partsTab.innerHTML = html.join('');
  partsTab.addEventListener('click', (e) => {
    const id = e.target.closest('.item')?.dataset.id;
    const p = parts.find((x) => x.id === id);
    if (p) {
      select(p);
      const c = new THREE.Box3().setFromObject(p.obj).getCenter(new THREE.Vector3());
      controls.target.copy(c);
    }
  });
}

// ---------------------------------------------------------------- CAD downloads
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
// ---------------------------------------------------------------- BOM
const bomTab = document.getElementById('tab-bom');
{
  const bom = billOfMaterials(parts);
  const total = bom.reduce((s, b) => s + b.massKg, 0);
  const rows = (hw) => bom.filter((b) => b.hardware === hw).map((b) => `<tr><td>${b.qty}</td><td>${b.name}</td><td>${(b.massKg * 1000).toFixed(0)} g</td></tr>`).join('');
  bomTab.innerHTML = `<div class="grp">Chi tiết chính</div><table><tr><th>SL</th><th>Tên</th><th>KL</th></tr>${rows(false)}</table>
    <div class="grp">Ốc vít & phụ kiện</div><table><tr><th>SL</th><th>Tên</th><th>KL</th></tr>${rows(true)}</table>
    <p><b>Tổng ≈ ${total.toFixed(2)} kg</b> (cả 2 motor). Ốc vít M5 + T-nut dùng chung một loại để dễ mua.</p>`;
}

// tabs
let cadPreview;
let cadActive = false;
let physicsPreview;
let physicsLoading;
document.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('#side .tab').forEach((tab) => { tab.hidden = tab.id !== `tab-${b.dataset.tab}`; });
  cadActive = b.dataset.tab === 'cad';
  const wasPhysics = physicsActive;
  physicsActive = b.dataset.tab === 'physics';
  if (physicsActive !== wasPhysics) resize();
  const separateView = cadActive || physicsActive;
  controls.enabled = !separateView;
  labelRenderer.domElement.hidden = separateView;
  infoEl.hidden = separateView;
  if (cadActive) {
    cadPreview ??= createCadPreview(renderer, plates, download);
  }
  if (cadPreview) cadPreview.controls.enabled = cadActive;
  if (physicsPreview) {
    physicsPreview.controls.enabled = physicsActive;
    if (!physicsActive) physicsPreview.pause();
  }
  if (physicsActive && !physicsLoading) {
    document.getElementById('physics-status').textContent = 'Đang tải Rapier…';
    physicsLoading = import('./physics-preview.js')
      .then(({ createPhysicsPreview }) => createPhysicsPreview(renderer))
      .then((preview) => {
        physicsPreview = preview;
        preview.controls.enabled = physicsActive;
      })
      .catch((error) => {
        console.error(error);
        document.getElementById('physics-status').textContent = 'Không mở được bài thử. Chọn lại tab để thử lại.';
        physicsLoading = undefined;
      });
  }
}));

// ---------------------------------------------------------------- loop
function loop() {
  if (physicsActive) {
    const clippingPlanes = renderer.clippingPlanes;
    renderer.clippingPlanes = [];
    physicsPreview?.render();
    renderer.clippingPlanes = clippingPlanes;
  }
  else if (cadActive) cadPreview.render();
  else {
    controls.update();
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }
  requestAnimationFrame(loop);
}
loop();
window.__detail = { parts, plates, setView, state, apply };
