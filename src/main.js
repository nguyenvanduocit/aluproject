import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { MODULE } from './robot.js';
import { createRig } from './rig.js';
import { createEnvironment } from './environment.js';
import { Sync, GRAVITY, v3, qrot } from './util.js';
import { createInput } from './input.js';

await RAPIER.init();

// ---------- renderer / scene ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9cc3e6);
scene.fog = new THREE.Fog(0x9cc3e6, 25, 60);
scene.add(new THREE.HemisphereLight(0xffffff, 0x4b5563, 0.9));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(6, 12, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
scene.add(sun, sun.target);

const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.05, 200);
camera.position.set(2, 2.5, -4);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
orbit.enabled = false;
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// ---------- parameters (bound to sliders) ----------
const params = { load: 12, stallTorque: 10, maxSpeed: 1.5, mu: 0.9, gyro: true };
const motorParams = () => ({
  stallTorque: params.stallTorque, noLoadOmega: params.maxSpeed / MODULE.wheelR,
  gyro: params.gyro, dt: SUB_DT,
});

// ---------- simulation state ----------
const SUB_DT = 1 / 240;
let sim; // { world, root, sync, rig, env }
let showDebug = true;
let camMode = 'chase';

function build() {
  if (sim) {
    scene.remove(sim.root);
    sim.world.free();
  }
  const world = new RAPIER.World(v3(0, -GRAVITY, 0));
  world.timestep = SUB_DT;
  world.integrationParameters.numSolverIterations = 8;
  // stiff contacts: the default 30 Hz soft contact lets small, heavily loaded parts sink through
  world.integrationParameters.contact_natural_frequency = 240;
  const root = new THREE.Group();
  scene.add(root);
  const sync = new Sync();
  const ctx = { world, RAPIER, scene: root, sync };

  const env = createEnvironment(ctx);
  const rig = createRig(ctx, v3(0, 0, 0), params.load);

  const debugLines = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, opacity: 0.85 }),
  );
  debugLines.renderOrder = 999;
  debugLines.frustumCulled = false;
  root.add(debugLines);

  sim = { world, root, sync, rig, env, debugLines, time: 0 };
  applyFriction();
}

function applyFriction() {
  for (const c of sim.env.colliders.ground) c.setFriction(params.mu);
}

// ---------- physics step ----------
function substep(input) {
  sim.rig.step(sim.world, input, motorParams(), SUB_DT);
  sim.time += SUB_DT;
}

// ---------- visuals ----------
function updateDebug() {
  const { debugLines, world } = sim;
  debugLines.visible = showDebug;
  if (!showDebug) return;
  const { vertices, colors } = world.debugRender();
  const g = debugLines.geometry;
  g.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  g.setAttribute('color', new THREE.BufferAttribute(colors, 4));
}

const camTarget = new THREE.Vector3();
const camPos = new THREE.Vector3();
function updateCamera(dt) {
  if (camMode === 'orbit') { orbit.update(); return; }
  const b = sim.rig.stroller.body;
  const p = b.translation();
  const fwd = qrot(b.rotation(), v3(0, 0, 1));
  const yaw = Math.atan2(fwd.x, fwd.z);
  const off = { chase: [1.6, 1.5, -2.6], module: [0.55, 0.12, 0.6], top: [0, 9, -0.01] }[camMode];
  // offset in the stroller's yaw frame: [right-ish x, up, forward z]
  const want = new THREE.Vector3(
    p.x + Math.cos(yaw) * off[0] + Math.sin(yaw) * off[2], p.y + off[1], p.z - Math.sin(yaw) * off[0] + Math.cos(yaw) * off[2],
  );
  if (camMode === 'module') { const m = sim.rig.mod.body.translation(); p.x = m.x; p.y = m.y; p.z = m.z; }
  const k = 1 - Math.exp(-dt * 4);
  camPos.lerp(want, k);
  camTarget.lerp(new THREE.Vector3(p.x, p.y + 0.2, p.z), k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
  sun.position.set(p.x + 6, 12, p.z + 4);
  sun.target.position.set(p.x, 0, p.z);
}

// ---------- telemetry ----------
const telEl = document.getElementById('telemetry');
const fmt = (x, d = 1) => x.toFixed(d).padStart(6);
const span = (cls, s) => `<span class="${cls}">${s}</span>`;

function telemetry() {
  const { rig } = sim;
  const { mod } = rig;
  const v = rig.forwardSpeed();
  const pitch = rig.pitch();
  const cap = rig.capability({ stallTorque: params.stallTorque, mu: params.mu });
  const g = GRAVITY;
  const nMeasured = mod.wheels.reduce((s, w) => s + w.normal, 0);
  const tractionNow = params.mu * nMeasured;
  const needNow = cap.m * g * (Math.sin(pitch) + 0.02 * Math.cos(pitch));
  const driveNow = Math.min(cap.fMotor, tractionNow);
  const margin = driveNow - needNow;
  const status = margin > 20 ? span('ok', 'ĐỦ MẠNH') : margin > 0 ? span('warn', 'SÁT GIỚI HẠN') : span('bad', 'KHÔNG ĐỦ');
  const slip = mod.wheels.reduce((s, w) => s + (w.omega * MODULE.wheelR - v), 0) / 2;
  const [wr, wl] = mod.wheels; // side -1 = right, +1 = left

  telEl.innerHTML = [
    `Tốc độ          ${fmt(v * 3.6)} km/h  (${fmt(v, 2)} m/s)`,
    `Độ dốc          ${fmt((pitch * 180) / Math.PI)} °`,
    `Khối lượng      xe+tải ${rig.stroller.mass().toFixed(1)} kg · module ${mod.mass().toFixed(1)} kg`,
    ``,
    `Góc lái         ${fmt((rig.steerAngle() * 180) / Math.PI)} °  (servo + cam lái kart, tối đa ±${Math.round((MODULE.steerMax * 180) / Math.PI)}°)`,
    `Motor T / P     ${fmt(wl.torque)} / ${fmt(wr.torque)} N·m`,
    `Tải lên bánh dẫn ${fmt(nMeasured, 0)} N  (${((100 * nMeasured) / (cap.m * g)).toFixed(0)}% trọng lượng, đo từ contact)`,
    `Trượt bánh      ${fmt(slip, 2)} m/s ${Math.abs(slip) > 0.2 ? span('warn', '⚠ trượt') : ''}`,
    `Công suất cơ    ${fmt(mod.power(), 0)} W`,
    ``,
    `Lực đẩy max     motor 2×${params.stallTorque}/${MODULE.wheelR} = ${cap.fMotor.toFixed(0)} N`,
    `                bám μ·N = ${tractionNow.toFixed(0)} N`,
    `Cần lúc này     ${fmt(needNow, 0)} N  → ${status}`,
    `Dốc tối đa      ≈ ${cap.maxSlope.toFixed(1)}°  (trên phẳng giới hạn bởi: ${cap.flat.limit})`,
    `Trọng tâm       ${(cap.b * 100).toFixed(0)} cm trước trục sau · cao ${(cap.h * 100).toFixed(0)} cm`,
    `Chổng sau       đầu xe nhấc ở dốc ${cap.tipBackSlope.toFixed(0)}° (xe gốc ${cap.original.tipBackSlope.toFixed(0)}°)`,
    `                treo túi ${cap.bagMax.toFixed(0)} kg ở tay đẩy (xe gốc ${cap.original.bagMax.toFixed(0)} kg) · tăng tốc ${cap.frontLiftAccel.toFixed(0)} m/s²`,
  ].join('\n');
}

// ---------- UI ----------
const $ = (id) => document.getElementById(id);
function bindSlider(id, key, onChange) {
  const s = $('s-' + id);
  const out = $('v-' + id);
  const set = () => { params[key] = parseFloat(s.value); out.textContent = s.value; onChange?.(); };
  s.addEventListener('input', set);
  set();
}
bindSlider('load', 'load', () => sim?.rig.stroller.setLoad(params.load));
bindSlider('torque', 'stallTorque');
bindSlider('speed', 'maxSpeed');
bindSlider('mu', 'mu', () => sim && applyFriction());

const toastEl = $('toast');
let toastTimer;
function toast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

const actions = {
  debug() { showDebug = !showDebug; $('b-debug').classList.toggle('on', showDebug); },
  xray() {
    const g = sim.rig.stroller.group;
    g.visible = !g.visible;
    toast(g.visible ? 'Hiện xe đẩy' : 'Ẩn xe đẩy (xem module)');
  },
  gyro() {
    params.gyro = !params.gyro;
    $('b-gyro').classList.toggle('on', params.gyro);
    toast(params.gyro ? 'Gyro giữ hướng: BẬT' : 'Gyro giữ hướng: TẮT');
  },
  cam() {
    camMode = { chase: 'module', module: 'orbit', orbit: 'top', top: 'chase' }[camMode];
    orbit.enabled = camMode === 'orbit';
    if (orbit.enabled) { const p = sim.rig.mod.body.translation(); orbit.target.set(p.x, p.y, p.z); }
    toast('Camera: ' + camMode);
  },
  reset() { build(); toast('Reset'); },
};
$('b-debug').onclick = actions.debug;
$('b-cam').onclick = actions.cam;
$('b-gyro').onclick = actions.gyro;
$('b-gyro').classList.add('on');
$('b-reset').onclick = actions.reset;
$('b-debug').classList.toggle('on', showDebug);

const input = createInput({ x: actions.xray, g: actions.gyro, c: actions.debug, v: actions.cam, r: actions.reset });

// ---------- main loop ----------
build();
camPos.set(2, 2.5, -4);

const clock = new THREE.Clock();
let acc = 0;
let telTimer = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const cmd = input.update(dt);
  acc += dt;
  while (acc >= SUB_DT) { substep(cmd); acc -= SUB_DT; }
  sim.sync.update();
  sim.rig.mod.updateVisuals();
  updateDebug();
  updateCamera(dt);
  telTimer -= dt;
  if (telTimer <= 0) { telemetry(); telTimer = 0.1; }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();

// expose for debugging / automated checks
window.__sim = () => sim;
