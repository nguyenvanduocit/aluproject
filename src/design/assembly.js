import * as THREE from 'three';
import { SPEC, ALU_DENSITY, PROFILE_2020_KG_PER_MM } from './spec.js';
import {
  MAT, roundedRect, plateMesh, plateMass, socketScrew, countersunkScrew, buttonScrew, hexBolt, hexNut, washer, tNut,
  cornerBracket2020, tube, orient, tieRod, poseTieRod, ROD_END_8,
} from './geom.js';
import { loadCadMesh } from './cadmesh.js';
import { profile2020, hubMotorWheel } from '../models.js';

/**
 * Detailed stroller-mount + rack-steered drive-module assembly, in the assembly frame A (mm, see spec.js).
 *
 * Returns { parts, plates } where each part is
 *   { id, name, group: 'stroller' | 'module' | 'knuckle' | 'wheel', obj, explode: [x,y,z] mm, info, massKg,
 *     collider?: { half: [x,y,z], pos: [x,y,z], rotY?, cylinder? },
 *     detailOnly? (drawn only in the detail viewer, e.g. the stroller's own leg stubs) }
 * and plates are the 2D plate definitions used for the drawings (SVG/DXF).
 */
export function buildAssembly() {
  const S = SPEC;
  const Y = S.y;
  const parts = [];
  const connections = [];
  const connect = (a, b, options = {}) => {
    connections.push({ a, b, kind: 'fixed', ...options });
  };
  const retain = (parent, ...items) => {
    for (const item of items) connect(parent, item.id, { hardware: true });
  };
  const add = (p) => { parts.push(p); return p; };
  const at = (obj, x, y, z) => { obj.position.set(x, y, z); return obj; };
  /** 2020 corner bracket with its inner corner at `corner`, leg A running along `a`, leg B along `b` (unit vectors).
   *  Each leg presses on the profile lying on the far side of the other leg. */
  const bracketAt = (corner, a, b) => {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const br = cornerBracket2020();
    br.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(A, B, A.clone().cross(B)));
    br.position.set(...corner);
    return br;
  };
  const hw = (group, obj, explode, name = null) =>
    add({ id: `hw${parts.length}`, name: name ?? obj.userData.bom, group, obj, explode, hardware: true, massKg: obj.userData.massKg });

  // The standard 2020 bracket has one M5 fastener on each leg. Locate
  // the fasteners from the same bracket transform used by the assembly.
  function fastenBracket(bracket, first, second) {
    bracket.obj.updateMatrixWorld(true);
    const mesh = bracket.obj.children[0]?.userData.bom ? bracket.obj.children[0] : bracket.obj;
    for (const [parent, point, normal] of [
      [first, new THREE.Vector3(10, 3, 0), new THREE.Vector3(0, 1, 0)],
      [second, new THREE.Vector3(3, 10, 0), new THREE.Vector3(1, 0, 0)],
    ]) {
      point.applyMatrix4(mesh.matrixWorld);
      normal.transformDirection(mesh.matrixWorld);
      const screw = buttonScrew(5, 8);
      screw.position.copy(point);
      screw.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      const nut = tNut();
      nut.position.copy(point).addScaledVector(normal, -3);
      nut.quaternion.copy(screw.quaternion);
      const boltPart = hw('module', screw, bracket.explode);
      const nutPart = hw('module', nut, bracket.explode);
      retain(bracket.id, boltPart);
      retain(parent, nutPart);
      connect(bracket.id, parent, { label: 'Ke góc 2020 · M5', requires: [boltPart.id, nutPart.id] });
    }
  }

  // ============================================================ STROLLER SIDE
  const legX = S.legSpacing / 2;

  // leg stubs (the stroller's own tubes, shown for context)
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(S.legD / 2, S.legD / 2, 220, 24), MAT.legTube);
    leg.castShadow = true;
    add({
      id: `leg${sx}`, name: `Chân trước CỦA XE ĐẨY Ø${S.legD} (${sx > 0 ? 'trái' : 'phải'}) — không phải đồ mua, chỉ vẽ để thấy chỗ kẹp (đã tháo bánh xoay)`,
      group: 'stroller', obj: at(leg, sx * legX, Y.legBottom + 110, 0), explode: [0, 260, 0], detailOnly: true,
      info: { note: 'Đo đường kính thật của ống. Nếu đầu ống có đế cắm bánh xoay bằng nhựa thì tháo ra hoặc kẹp phía trên đế.' },
    });
  }

  // cross bar 2020
  {
    const bar = profile2020(S.bar.len / 1000, 'x');
    bar.scale.setScalar(1000);
    add({
      id: 'bar', name: `Nhôm 2020 thanh kẹp ${S.bar.len} mm`, group: 'stroller',
      obj: at(bar, 0, Y.barBot + S.P / 2, 0), explode: [0, 90, 0],
      massKg: PROFILE_2020_KG_PER_MM * S.bar.len,
      collider: { half: [S.bar.len / 2, S.P / 2, S.P / 2], pos: [0, Y.barBot + S.P / 2, 0] },
      info: { material: 'Nhôm định hình 2020 rãnh 6', dims: `${S.bar.len} mm`, note: 'Khoan xuyên đứng Ø8.5 ở chính giữa cho chốt xoay M8.' },
    });
  }

  // leg mounts (all bought): galvanised steel L bracket on the bar top, outboard of each leg, and a rubber-lined
  // pipe clamp Ø22 (M8 boss) around the leg, bolted through the bracket's vertical leg
  const LM = S.legMount;
  const ringR = S.legD / 2 + 1.5; // inner radius incl. rubber
  const flangeX = legX + ringR + LM.ringT + LM.boss; // inner face of the vertical leg of the L
  for (const sx of [-1, 1]) {
    const sideName = sx > 0 ? 'trái' : 'phải';
    const L = new THREE.Group();
    const vert = new THREE.Mesh(new THREE.BoxGeometry(LM.lt, LM.lh, LM.lw), MAT.zinc);
    vert.position.set(sx * (flangeX + LM.lt / 2), Y.barTop + LM.lh / 2, 0);
    const horiz = new THREE.Mesh(new THREE.BoxGeometry(LM.ll, LM.lt, LM.lw), MAT.zinc);
    horiz.position.set(sx * (flangeX + LM.ll / 2), Y.barTop + LM.lt / 2, 0);
    L.add(vert, horiz);
    add({
      id: `lbracket${sx}`, name: `Ke L thép mạ kẽm ${LM.ll}×${LM.lh}×${LM.lw}×${LM.lt} (có sẵn lỗ Ø8.5)`, group: 'stroller', obj: L,
      explode: [sx * 60, 120, 0], massKg: 0.12,
      collider: { half: [LM.ll / 2, LM.lh / 2, LM.lw / 2], pos: [sx * (flangeX + LM.ll / 2), Y.barTop + LM.lh / 2, 0] },
      info: { material: 'Mua ở tiệm kim khí / Shopee: "ke góc L thép 50x50"', note: 'Cánh nằm bắt xuống rãnh trên thanh 2020 bằng M5 + T-nut. Cánh đứng bắt cùm ống bằng M8.' },
    });
    const barWasher = hw('stroller', at(washer(5, 12, 1), sx * (flangeX + LM.ll - 15), Y.barTop + LM.lt + 1, 0), [sx * 60, 160, 0]);
    const barBolt = hw('stroller', at(buttonScrew(5, 12), sx * (flangeX + LM.ll - 15), Y.barTop + LM.lt + 1, 0), [sx * 60, 180, 0]);
    parts[parts.length - 1].boltX = flangeX + LM.ll - 15; // must land on the cross bar
    const barNut = hw('stroller', at(tNut(), sx * (flangeX + LM.ll - 15), Y.barTop - 2, 0), [sx * 60, 70, 0]);
    retain(`lbracket${sx}`, barWasher, barBolt);
    retain('bar', barNut);
    connect('bar', `lbracket${sx}`, { label: 'Ke chân · M5', requires: [barBolt.id, barNut.id] });
    // pipe clamp: rubber-lined ring + M8 boss pointing outboard
    const pc = new THREE.Group();
    const ring = tube(2 * (ringR + LM.ringT), 2 * ringR, LM.ringW, MAT.zinc, 'x');
    ring.position.y = LM.ringW / 2;
    const rub = tube(2 * ringR, S.legD, LM.ringW, MAT.rubber, 'x');
    rub.position.y = LM.ringW / 2;
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(6, 6, LM.boss, 6), MAT.zinc);
    boss.rotation.z = Math.PI / 2;
    boss.position.x = sx * (ringR + LM.ringT + LM.boss / 2);
    pc.add(ring, rub, boss);
    add({
      id: `pipeclamp${sx}`, name: `Cùm ống có đệm cao su Ø${S.legD} ren M8 (${sideName})`, group: 'stroller',
      obj: at(pc, sx * legX, Y.barTop + LM.clampY, 0), explode: [0, 160, 0], massKg: 0.06,
      info: { material: 'Mua ở tiệm điện nước / Shopee: "cùm treo ống có cao su phi 21-22, ren M8"', note: 'Siết cùm quanh ống chân; đáy ống đứng trên mặt thanh 2020.' },
    });
    const clampWasher = hw('stroller', at(orient(washer(8), sx > 0 ? '-x' : '+x'), sx * (flangeX + LM.lt + 1.6), Y.barTop + LM.clampY, 0), [sx * 120, 160, 0]);
    const clampBolt = hw('stroller', at(orient(hexBolt(8, 20), sx > 0 ? '-x' : '+x'), sx * (flangeX + LM.lt + 1.6), Y.barTop + LM.clampY, 0), [sx * 140, 160, 0]);
    retain(`lbracket${sx}`, clampWasher, clampBolt);
    connect(`lbracket${sx}`, `pipeclamp${sx}`, { label: 'Cùm chân · M8', requires: [clampBolt.id] });
  }

  // module 2020 frame, bolted straight under the cross bar
  const R = S.rails;
  const K = S.rack;
  const V = { railTop: Y.railTop, sideX: K.sideX, crossLen: 2 * (K.sideX + S.P / 2), hubX: K.hubX };
  const railY = V.railTop - S.P / 2;
  const railBot = V.railTop - S.P;
  const trayBot = railBot - S.tray.t;
  for (const z of [R.frontZ, R.rearZ]) {
    const p = profile2020(V.crossLen / 1000, 'x');
    p.scale.setScalar(1000);
    add({
      id: `cross${z}`, name: `Nhôm 2020 khung ngang ${V.crossLen} mm (${z > 0 ? 'trước' : 'sau'})`, group: 'module',
      obj: at(p, 0, railY, z), explode: [0, -100, 0], massKg: PROFILE_2020_KG_PER_MM * V.crossLen,
      collider: { half: [V.crossLen / 2, S.P / 2, S.P / 2], pos: [0, railY, z] },
    });
  }
  for (const sx of [-1, 1]) {
    const p = profile2020(R.sideLen / 1000, 'z');
    p.scale.setScalar(1000);
    add({
      id: `side${sx}`, name: `Nhôm 2020 khung dọc ${R.sideLen} mm (${sx > 0 ? 'trái' : 'phải'})`, group: 'module',
      obj: at(p, sx * V.sideX, railY, R.midZ), explode: [sx * 30, -100, 0], massKg: PROFILE_2020_KG_PER_MM * R.sideLen,
      collider: { half: [S.P / 2, S.P / 2, R.sideLen / 2], pos: [sx * V.sideX, railY, R.midZ] },
    });
    for (const sz of [-1, 1]) {
      const cz = sz > 0 ? R.frontZ : R.rearZ;
      const br = cornerBracket2020();
      br.rotation.set(Math.PI / 2, 0, 0); // legs +X, +Z → rotate to the inside corner
      const wrap = new THREE.Group();
      wrap.add(br);
      wrap.rotation.y = sx > 0 ? (sz > 0 ? Math.PI : -Math.PI / 2) : (sz > 0 ? Math.PI / 2 : 0);
      at(wrap, sx * (V.sideX - S.P / 2), railY, cz - sz * (S.P / 2));
      wrap.userData = br.userData;
      const bracket = hw('module', wrap, [sx * 15, -100, sz * 15]);
      // The first leg can point along either rail after the corner rotation.
      wrap.updateMatrixWorld(true);
      const firstLeg = new THREE.Vector3(1, 0, 0).transformDirection(br.matrixWorld);
      const frameRails = [`cross${cz}`, `side${sx}`];
      if (Math.abs(firstLeg.z) > 0.5) frameRails.reverse();
      fastenBracket(bracket, ...frameRails);
    }
  }

  // battery tray + battery + controller + steering sensor
  const T = S.tray;
  const SV = S.servo;
  const bat = S.battery;
  // steering servo hangs under the tray (ears bolted to its underside, body up through a cut-out)
  const CAD = SV.cad;
  const svBodyZ = SV.shaftZ + SV.bodyDir * CAD.shaftX; // servo body centre
  const trayBolts = [150, -150].flatMap((u) => [R.frontZ, R.rearZ].map((v) => [u, v]));
  const C = S.controller;
  const trayDef = {
    id: 'tray', name: 'Khay pin + servo lái', t: T.t, material: 'Nhôm 5052 dày 3 mm (đặt cắt laser theo file DXF)',
    // drawing coordinates: u = x, v = z − tray.z (origin = tray centre)
    outline: roundedRect(T.w, T.d, 15),
    holes: [
      ...trayBolts.map(([u, v]) => ({ u, v: v - T.z, d: 5.5, label: 'M5 (bắt rãnh dưới thanh ngang)' })),
      ...[-110, 110].flatMap((x) => [bat.z - 20, bat.z + 20].map((z) => ({ u: x, v: z - T.z, d: 6, label: 'lỗ luồn dây rút / dây dán buộc pin' }))),
      ...[[C.x - 50, C.z - 12], [C.x - 50, C.z + 12], [C.x + 50, C.z - 12], [C.x + 50, C.z + 12]].map(([u, v]) => ({ u, v: v - T.z, d: 4, label: 'lỗ dây rút buộc mạch' })),
      ...[-1, 1].flatMap((ex) => [-1, 1].map((ez) => ({ u: (ex * CAD.holeW) / 2, v: svBodyZ + (ez * CAD.holeL) / 2 - T.z, d: 4.5, label: `M4 bắt tai servo (lỗ cách ${CAD.holeL}×${CAD.holeW} theo bản vẽ hãng)` }))),
    ],
    cutouts: [{ u: 0, v: svBodyZ - T.z, w: CAD.bodyW + 1, h: CAD.bodyL + 1, label: 'thân servo lọt lên qua lỗ này' }],
    note: `Tâm khay lệch ${T.z} mm về trước so với chân xe đẩy. Servo bắt thẳng dưới khay bằng 4 vít M4.`,
  };
  add({
    id: 'tray', name: trayDef.name, group: 'module', obj: at(plateMesh(trayDef), 0, trayBot, T.z), explode: [0, -170, 0],
    massKg: plateMass(trayDef), drawing: trayDef,
    collider: { half: [T.w / 2, T.t / 2, T.d / 2], pos: [0, trayBot + T.t / 2, T.z] },
    info: { material: trayDef.material, note: 'Pin và mạch nằm TRÊN khay, trong lòng khung 2020, buộc bằng dây dán; chỉ servo lái treo dưới khay.' },
  });
  for (const [u, v] of trayBolts) {
    const screw = hw('module', at(orient(buttonScrew(5, 8), '+y'), u, trayBot, v), [0, -190, 0]);
    const nut = hw('module', at(orient(tNut(), '+y'), u, railBot + 2, v), [0, -120, 0]);
    retain('tray', screw);
    retain(`cross${v}`, nut);
    connect('tray', `cross${v}`, { label: 'Khay → khung · M5', requires: [screw.id, nut.id] });
  }
  connect('tray', 'battery', { label: 'Dây đai pin' });
  connect('tray', 'controller', { label: 'Dây giữ mạch' });
  {
    const g = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(bat.w, bat.h, bat.d), MAT.battery);
    box.castShadow = true;
    g.add(box);
    for (const z of [-20, 20]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(bat.w + 2, bat.h + 2, 12), MAT.rubber);
      strap.position.z = z;
      g.add(strap);
    }
    const y = railBot + bat.h / 2; // on top of the tray, inside the frame
    add({
      id: 'battery', name: 'Pin 36V 10S2P 4.4Ah (pin xe scooter, buộc dây dán)', group: 'module', obj: at(g, 0, y, bat.z), explode: [0, 250, 40], massKg: bat.mass,
      collider: { half: [bat.w / 2, bat.h / 2, bat.d / 2], pos: [0, y, bat.z] },
    });
    const c = S.controller;
    const cy = railBot + c.h / 2;
    const ctrl = new THREE.Mesh(new THREE.BoxGeometry(c.w, c.h, c.d), MAT.ctrl);
    add({
      id: 'controller', name: 'Mạch điều khiển 2 motor BLDC + bộ thu RC + IMU', group: 'module', obj: at(ctrl, c.x, cy, c.z), explode: [80, 240, 0], massKg: c.mass,
      collider: { half: [c.w / 2, c.h / 2, c.d / 2], pos: [c.x, cy, c.z] },
    });
  }

  // ============================================================ STEERING (go-kart knuckle kit + RC servo)
  let uEarDef = null, uBackDef = null;
  {
    const ST = MAT.blackOxide;
    const steel = new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.8, roughness: 0.45 });
    const paint = new THREE.MeshStandardMaterial({ color: 0x151515, metalness: 0.4, roughness: 0.5 });
    const SVO = S.servo;
    const STEEL_KG = 7.85e-6;

    // cross bar ↔ side rails: 4 corner brackets (bar sits on top of the side rails)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const br = cornerBracket2020();
        br.rotation.y = sz > 0 ? -Math.PI / 2 : Math.PI / 2;
        at(br, sx * V.sideX, V.railTop, sz * (S.P / 2));
        fastenBracket(hw('module', br, [0, 60, sz * 20]), `side${sx}`, 'bar');
      }
    }
    // kingpin posts (2020, under the side rails)
    const postLen = railBot - K.postBotY;
    for (const sx of [-1, 1]) {
      const p = profile2020(postLen / 1000, 'y');
      p.scale.setScalar(1000);
      const y = K.postBotY + postLen / 2;
      add({
        id: `post${sx}`, name: `Nhôm 2020 trụ bát lái ${postLen} mm`, group: 'module', obj: at(p, sx * V.sideX, y, 0),
        explode: [sx * 40, -100, 0], massKg: PROFILE_2020_KG_PER_MM * postLen,
        collider: { half: [S.P / 2, postLen / 2, S.P / 2], pos: [sx * V.sideX, y, 0] },
      });
      for (const sz of [-1, 1]) {
        // under the side rail, on the front/back face of the post
        const bracket = hw('module', bracketAt([sx * V.sideX, railBot, sz * (S.P / 2)], [0, 0, sz], [0, -1, 0]), [sx * 40, -100, sz * 20]);
        fastenBracket(bracket, `side${sx}`, `post${sx}`);
      }
    }

    // ---- per side: U bracket + kingpin + knuckle + hub-motor axle hardware
    const pinY = K.tubeY;
    const earBotTop = pinY - K.earGap / 2; // inner faces of the ears
    const earTopBot = pinY + K.earGap / 2;
    const earLen = K.kingpinX - (K.uBaseX + K.earT);
    const earR = 22;
    const earDef = (sx) => {
      const pts = [[sx * (K.uBaseX + K.earT), -earR], [sx * K.kingpinX, -earR]];
      for (let i = 1; i < 12; i++) { const a = -Math.PI / 2 + (i / 12) * Math.PI; pts.push([sx * (K.kingpinX + Math.cos(a) * earR), Math.sin(a) * earR]); }
      pts.push([sx * K.kingpinX, earR], [sx * (K.uBaseX + K.earT), earR]);
      return { outline: sx > 0 ? pts : pts.slice().reverse(), holes: [{ u: sx * K.kingpinX, v: 0, d: 10.5 }], t: K.earT, density: STEEL_KG };
    };
    // U bracket (kingpin yoke): knuckles are often sold without it → 3 laser-cut 3 mm steel pieces welded into a U
    const uH = K.earGap + 2 * K.earT;
    {
      const e = earDef(1), u0 = K.uBaseX + K.earT;
      uEarDef = {
        id: 'u-ear', name: 'Tai bát chữ U trụ lái ×4', t: K.earT, material: 'Thép CT3 dày 3 mm — đặt cắt laser theo file DXF', density: STEEL_KG,
        outline: e.outline.map(([u, v]) => [u - u0, v]), holes: [{ u: K.kingpinX - u0, v: 0, d: 10.5, label: 'chốt lái M10 (đo lại theo ống cam lái)' }],
        note: `Hàn đầu thẳng (u 0) vuông góc lên tấm lưng, 2 tai song song, lòng giữa 2 tai đúng ${K.earGap} mm (kẹp cam lái + 2 long đen). Đầu tròn chĩa ra ngoài.`,
      };
      uBackDef = {
        id: 'u-back', name: 'Tấm lưng bát chữ U trụ lái ×2', t: K.earT, material: 'Thép CT3 dày 3 mm — đặt cắt laser theo file DXF', density: STEEL_KG,
        outline: roundedRect(K.earW, uH, 3), // u = Z (along the post), v = Y (height), centre = kingpin height
        holes: [-12, 12].map((v) => ({ u: 0, v, d: 5.5, label: 'M5 vào rãnh ngoài trụ 2020' })),
        note: `Tai hàn ở 2 mép trên/dưới (v ±${(uH / 2 - K.earT / 2).toFixed(1)}), mặt trong 2 tai cách nhau ${K.earGap} mm. Hàn kín 2 bên mỗi tai. Kẹp gá chốt M10 + cam lái vào lúc hàn để 2 lỗ thẳng hàng.`,
      };
    }
    // the kit stub lies straight on top of the one-sided motor axle; 2 bought M6 U-bolts go around both rods
    // (bend under the motor axle, legs up past the stub, the U-bolt's own flat plate + nuts on top of the stub)
    const UB = S.axleUBolt;
    const ay = Y.axle;
    const axleIn = K.hubX - S.hub.shellHalfW; // motor inboard face
    const axleEnd = axleIn - S.hub.axleOut;
    const stubEnd = axleIn - UB.gap; // cut the kit stub here (just short of the motor face)
    const stubLen = stubEnd - (K.kingpinX + K.tubeOD / 2);
    const clampCx = (axleEnd + stubEnd) / 2;
    const ubR = UB.inner / 2 + UB.d / 2; // U-bolt centre-line radius
    const stubTop = pinY + K.stubD / 2;
    for (const sx of [-1, 1]) {
      const sideName = sx > 0 ? 'trái' : 'phải';
      // U bracket (kit part): base + 2 ears
      const ub = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(K.earT, K.earGap + 2 * K.earT, K.earW), steel);
      base.position.set(sx * (K.uBaseX + K.earT / 2), pinY, 0);
      ub.add(base);
      for (const ey of [earBotTop - K.earT, earTopBot]) {
        const e = plateMesh(earDef(sx), steel);
        e.position.y = ey;
        ub.add(e);
      }
      add({
        id: `ubracket${sx}`, name: `Bát chữ U trụ lái (3 tấm thép 3 mm cắt laser, hàn) ${sideName}`, group: 'module', obj: ub, explode: [sx * 60, -100, 0],
        massKg: plateMass(uBackDef) + 2 * plateMass(uEarDef), drawing: sx > 0 ? uEarDef : null,
        collider: { half: [K.earT / 2, K.earGap / 2 + K.earT, K.earW / 2], pos: [sx * (K.uBaseX + K.earT / 2), pinY, 0] },
        info: { material: 'Cam lái mua lẻ thường không kèm bát này → 1 tấm lưng + 2 tai thép 3 mm cắt laser (u-back.dxf, u-ear.dxf), mang ra tiệm hàn thành chữ U. Nếu bộ kit có sẵn bát chữ U/C thì dùng luôn, đo lòng bát rồi sửa earGap.', dims: `lòng ${K.earGap} mm, tai dài ${earLen + earR} mm`, note: 'Lưng U bắt vào rãnh ngoài trụ 2020 bằng 2 vít M5 + T-nut (lỗ đã có trên bản vẽ).' },
      });
      for (const y of [pinY - 12, pinY + 12]) {
        const screw = hw('module', at(orient(buttonScrew(5, 10), sx > 0 ? '-x' : '+x'), sx * (K.uBaseX + K.earT), y, 0), [sx * 90, -100, 0]);
        const nut = hw('module', at(orient(tNut(), sx > 0 ? '-x' : '+x'), sx * (K.uBaseX - 2), y, 0), [sx * 30, -100, 0]);
        retain(`ubracket${sx}`, screw);
        retain(`post${sx}`, nut);
        connect(`ubracket${sx}`, `post${sx}`, { label: 'Bát U → trụ · M5', requires: [screw.id, nut.id] });
      }
      // kingpin M10 + washers
      const topWasher = hw('module', at(washer(10), sx * K.kingpinX, earTopBot + K.earT + 2, 0), [sx * 60, 40, 0]);
      const kingpin = hw('module', at(hexBolt(10, 65), sx * K.kingpinX, earTopBot + K.earT + 2, 0), [sx * 60, 120, 0], 'Chốt lái: bu lông M10×65 (kèm kit)');
      const kingpinNut = hw('module', at(hexNut(10, true), sx * K.kingpinX, earBotTop - K.earT, 0), [sx * 60, -160, 0]);
      retain(`ubracket${sx}`, topWasher, kingpin);
      retain(kingpin.id, kingpinNut);
      connect(`ubracket${sx}`, `knuckle${sx}`, {
        kind: 'revolute', label: 'Chốt lái · M10', axis: [0, 1, 0], anchor: [sx * K.kingpinX, pinY, 0],
        limits: [-K.steerMaxDeg, K.steerMaxDeg].map(THREE.MathUtils.degToRad), requires: [kingpin.id, kingpinNut.id],
      });
      for (const y of [earTopBot, earBotTop + 1.5]) retain(kingpin.id, hw('knuckle', at(washer(10, 22, 1.5, 'Long đen chặn M10 Ø22 (đệm cam lái)'), sx * K.kingpinX, y, 0), [sx * 120, -100, 0]));

      // knuckle (rotating about the kingpin): kit tube + arm + stub (cut just short of the motor)
      const tubeLen = K.earGap - 3;
      const kn = tube(K.tubeOD, 10.5, tubeLen, paint, 'Thân cam lái');
      kn.position.set(sx * K.kingpinX, pinY + tubeLen / 2, 0);
      const stub = new THREE.Mesh(new THREE.CylinderGeometry(K.stubD / 2, K.stubD / 2, stubLen + 2, 20), paint);
      stub.rotation.z = Math.PI / 2;
      stub.position.set(sx * (K.kingpinX + K.tubeOD / 2 + stubLen / 2 - 1), pinY, 0);
      // steering arm (kit): tapered 4 mm plate, eye Ø10.2 at armLen. Knuckle is fitted upside down (swapped L↔R) so the arm
      // points forward and sits above the stub.
      const armShape = [[0, -12], [K.armLen, -11], ...Array.from({ length: 11 }, (_, i) => { const a = -Math.PI / 2 + (i / 10) * Math.PI; return [K.armLen + Math.cos(a) * 11, Math.sin(a) * 11]; }), [K.armLen, 11], [0, 12]];
      const armDef = { outline: armShape, holes: [{ u: K.armLen, v: 0, d: 10.2 }], t: K.armT, density: STEEL_KG };
      const arm = plateMesh(armDef, paint);
      arm.rotation.y = -K.armDir * (Math.PI / 2); // square to the stub, along armDir·Z
      arm.position.set(sx * K.kingpinX, K.armY - K.armT / 2, 0);
      const knG = new THREE.Group();
      knG.add(kn, stub, arm);
      const eye = [sx * K.kingpinX, K.armY, K.armDir * K.armLen];
      add({
        id: `knuckle${sx}`, name: `Cam lái ${sideName} (kit kart) + bát chữ L hàn`, group: 'knuckle', side: sx,
        obj: knG, explode: [sx * 120, -100, 0], massKg: 0.5,
        pivot: [sx * K.kingpinX, pinY, 0], eye,
        collider: { half: [(stubEnd - axleEnd) / 2, (stubTop + UB.plate.t - (ay - ubR - UB.d / 2)) / 2, UB.plate.w / 2], pos: [sx * clampCx, (stubTop + UB.plate.t + ay - ubR - UB.d / 2) / 2, 0] },
        info: {
          material: 'Kit cam lái xe kart (mua). Không hàn: trục cụt nằm đè lên trục motor, cột bằng 2 bulong chữ U',
          note: `Cắt trục cụt còn ${stubLen} mm tính từ thân cam lái (dừng cách mặt motor ${UB.gap} mm). Trục motor Ø${S.hub.axleD} nằm sát ngay dưới trục cụt, song song; 2 bulong chữ U M${UB.d} (lòng ${UB.inner}) ôm cả 2 trục, bản mã + đai ốc ở trên. Bánh đè trục motor lên trục cụt nên tải đứng truyền thẳng qua chỗ tiếp xúc. Trục có mặt vát thì cho mặt vát áp lên trục cụt. Lắp cam lái LỘN NGƯỢC và đổi bên (cam lái phải dùng cho bánh trái và ngược lại) để tay đòn chĩa thẳng ra TRƯỚC, nằm trên trục cụt — chừa chỗ phía sau cho giỏ xe đẩy. Scrub ${K.hubX - K.kingpinX} mm.`,
        },
      });
      // one-sided motor axle (stationary, part of the motor), tied under the kit stub
      const H = S.hub;
      const axOut = K.hubX - H.shellHalfW; // motor inboard face
      const axEnd = axOut - H.axleOut;
      const ax = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(H.axleD / 2, H.axleD / 2, H.axleOut, 20), MAT.aluBlack);
      shaft.rotation.z = Math.PI / 2;
      ax.add(shaft);
      const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(-sx * H.axleOut / 2, 0, 0), new THREE.Vector3(-sx * (H.axleOut / 2 + 10), 4, -4),
        new THREE.Vector3(-sx * (H.axleOut / 2 + 18), 18, -22), new THREE.Vector3(-sx * (H.axleOut / 2 + 30), 30, -45),
      ]), 12, 3, 8), MAT.rubber);
      ax.add(cable);
      add({ id: `kaxle${sx}`, name: `Trục motor Ø${H.axleD} một bên (sẵn trên motor, dây ra ở đầu trục)`, group: 'knuckle', side: sx, obj: at(ax, sx * (axEnd + H.axleOut / 2), ay, 0), explode: [sx * 180, -100, 0], massKg: 0 });
      // 2 M6 U-bolts around motor axle + stub, flat plate and nuts on top of the stub
      for (const dx of [-UB.pitchX / 2, UB.pitchX / 2]) {
        const ug = new THREE.Group();
        const arcGeo = new THREE.TorusGeometry(ubR, UB.d / 2, 8, 20, Math.PI);
        arcGeo.rotateZ(Math.PI); // lower half
        arcGeo.rotateY(Math.PI / 2); // in the Z–Y plane (around an X axle)
        ug.add(new THREE.Mesh(arcGeo, MAT.zinc));
        const legH = stubTop + UB.plate.t + 10 - ay;
        for (const z of [-ubR, ubR]) {
          const leg = new THREE.Mesh(new THREE.CylinderGeometry(UB.d / 2, UB.d / 2, legH, 10), MAT.zinc);
          leg.position.set(0, legH / 2, z);
          ug.add(leg);
        }
        const plate = new THREE.Mesh(new THREE.BoxGeometry(UB.plate.l, UB.plate.t, UB.plate.w), MAT.zinc);
        plate.position.y = stubTop - ay + UB.plate.t / 2;
        ug.add(plate);
        ug.userData = { bom: `Bulong chữ U M${UB.d} lòng ${UB.inner} mm (ống phi 21), kèm bản mã + 2 đai ốc`, massKg: 0.04 };
        const clamp = hw('knuckle', at(ug, sx * (clampCx + dx), ay, 0), [sx * 150, -170, 0], ug.userData.bom);
        clamp.side = sx;
        const nuts = [-ubR, ubR].map((z) => hw('knuckle', at(orient(hexNut(UB.d, true), '+y'), sx * (clampCx + dx), stubTop + UB.plate.t, z), [sx * 150, -40, 0]));
        retain(`knuckle${sx}`, clamp);
        retain(clamp.id, ...nuts);
        connect(`knuckle${sx}`, `kaxle${sx}`, { label: 'Kẹp trục motor · U-bolt', requires: [clamp.id, ...nuts.map((nut) => nut.id)] });
      }
    }

    // ---- steering servo (exact DSSERVO CAD) + aluminium horn + 2 tie rods (M8 threaded rod + ISO rod ends).
    // Servo ears bolt straight under the battery tray (M4), body up through a cut-out, shaft pointing down.
    // CAD → assembly (bodyDir +1): (x, y, z) ↦ (−z, −y + Ty, −x + Tz); bodyDir −1 adds a half turn about Y
    const spY = trayBot; // ears bolted straight under the tray
    const Ty = spY + CAD.flangeY; // flange face (CAD y −0.5) against the tray underside
    const Tz = svBodyZ;
    const cadToA = (x, y, z) => [-SVO.bodyDir * z, -y + Ty, -SVO.bodyDir * x + Tz];
    // the servo itself: exact CAD mesh (loaded async in the browser)
    const sv = new THREE.Group();
    if (SVO.bodyDir < 0) sv.rotation.y = Math.PI;
    const cadRoot = new THREE.Group();
    cadRoot.rotation.set(Math.PI, Math.PI / 2, 0, 'YXZ'); // = (x,y,z) ↦ (−z, −y, −x)
    sv.add(cadRoot);
    const svPart = add({
      id: 'servo', name: `Servo lái DSSERVO DS5180 ${Math.round(SVO.torqueNm / 0.0981)} kg·cm ${SVO.volt} V, 180°, trục ${SVO.spline}T`, group: 'module',
      obj: at(sv, 0, Ty, Tz), explode: [0, -160, 0], massKg: SVO.mass,
      collider: { half: [CAD.bodyW / 2, (CAD.yTop - CAD.yBot) / 2, CAD.bodyL / 2], pos: [0, Ty - (CAD.yTop + CAD.yBot) / 2, Tz] },
      info: {
        material: `Mua: DSSERVO bản 80KG 180° + tay servo nhôm ${SVO.spline}T + servo saver ${SVO.spline}T; nguồn hạ áp 36V→8.4V ≥ 10 A`,
        dims: `Hình 3D lấy từ file CAD (STEP) của hãng: thân ${CAD.bodyL}×${CAD.bodyW}×48, lỗ bắt ${CAD.holeL}×${CAD.holeW}, trục cách đầu thân ${CAD.bodyL / 2 - CAD.shaftX} mm`,
        note: `Lực ở đầu tay servo = ${SVO.torqueNm} N·m / ${SVO.hornR} mm = ${(SVO.torqueNm / (SVO.hornR / 1000)).toFixed(0)} N → tổng mô-men lái ≈ ${((SVO.torqueNm / (SVO.hornR / 1000)) * K.armLen / 1000).toFixed(0)} N·m chia cho 2 bánh.`,
      },
    });
    cadRoot.userData.part = svPart;
    const black = new THREE.MeshStandardMaterial({ color: 0x1a1a1c, roughness: 0.6 });
    loadCadMesh('/models/ds5160.bin', cadRoot, {
      'SG-YOUYI': black, 'DG-YOUYI': black,
      'ZK-LV-YOUYI': new THREE.MeshStandardMaterial({ color: 0xc2185b, metalness: 0.7, roughness: 0.35 }),
      GE: new THREE.MeshStandardMaterial({ color: 0xd4d7dc, metalness: 0.9, roughness: 0.3 }),
    });
    for (const ex of [-1, 1]) for (const ez of [-1, 1]) {
      const x = (ex * CAD.holeW) / 2, z = Tz + (ez * CAD.holeL) / 2;
      const screw = hw('module', at(socketScrew(4, 12), x, spY + T.t, z), [0, 40, 0]);
      const nut = hw('module', at(hexNut(4, true), x, spY - CAD.earT, z), [0, -200, 0]);
      retain('tray', screw);
      retain(screw.id, nut);
      const hole = trayDef.holes.find((h) => h.d === 4.5 && Math.hypot(h.u - x, h.v + T.z - z) < 0.1);
      connect('tray', 'servo', { label: 'Servo → khay · M4', requires: [screw.id, nut.id], aligned: Boolean(hole) && Math.hypot(screw.obj.position.x - nut.obj.position.x, screw.obj.position.z - nut.obj.position.z) < 0.1 });
    }
    // horn on the spline (spline end = CAD y 23.7)
    const splineY = cadToA(CAD.shaftX, CAD.splineTop, 0)[1];
    const hornY = splineY - SVO.hornT / 2;
    const horn = new THREE.Group();
    const hornShape = [[-12, -10], [SVO.hornR, -7], ...Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + (i / 8) * Math.PI; return [SVO.hornR + Math.cos(a) * 7, Math.sin(a) * 7]; }), [SVO.hornR, 7], [-12, 10]];
    const hm = plateMesh({ outline: hornShape, holes: [{ u: SVO.hornR, v: 0, d: 8.2 }], t: SVO.hornT }, MAT.alu);
    hm.rotation.y = SVO.hornDir > 0 ? -Math.PI / 2 : Math.PI / 2; // +u → hornDir·Z
    hm.position.y = -SVO.hornT / 2;
    horn.add(hm);
    add({
      id: 'horn', name: `Tay servo nhôm ${SVO.spline}T, lỗ cách tâm ${SVO.hornR} mm (khoan rộng lỗ ngoài lên Ø8.2)`, group: 'module', dynamic: 'horn',
      obj: at(horn, 0, hornY, SVO.shaftZ), explode: [0, -220, 0], massKg: 0.03,
      info: { note: 'ĐO tay servo thật: khoảng cách tâm trục → lỗ ngoài. Nếu khác 65 mm, sửa servo.hornR trong spec.js để tính lại vị trí servo (Ackermann).' },
    });
    // both rod ends under the horn on one M8 bolt: left tie rod right under the horn, right tie rod below it
    const RE = ROD_END_8;
    const tipZ = SVO.shaftZ + SVO.hornDir * SVO.hornR;
    const hornBot = hornY - SVO.hornT / 2;
    const tipY = { 1: hornBot - 1 - RE.B / 2, '-1': hornBot - 1 - RE.B - 1 - RE.B / 2 };
    const hornBolt = hw('module', at(orient(socketScrew(8, 40), '+y'), 0, tipY['-1'] - RE.B / 2 - 1, tipZ), [0, -260, 0], 'Vít M8×40 + long đen + đai ốc khoá (2 rotin vào đầu tay servo)');
    hornBolt.dynamic = 'hornbolt';
    retain('horn', hornBolt);
    connect('servo', 'horn', { label: 'Tay servo · trục spline giữ tại vị trí trung tâm' });
    const eyeY = K.armY - K.armT / 2 - 1 - RE.B / 2; // rod end under the steering arm
    for (const sx of [-1, 1]) {
      const kn = parts.find((p) => p.group === 'knuckle' && p.pivot && p.side === sx);
      kn.eye = [kn.eye[0], eyeY, kn.eye[2]];
      const tr = tieRod();
      add({
        id: `tierod${sx}`, name: 'Thanh giằng lái: ty ren M8 + rotin cái M8 ren phải (đầu servo) + ren trái (đầu cam lái) + 2 đai ốc hãm', group: 'module', dynamic: 'tierod', side: sx, obj: tr,
        explode: [0, -170, 0], massKg: 0.12, rackEnd: [0, tipY[sx], tipZ],
      });
      poseTieRod(tr, new THREE.Vector3(0, tipY[sx], tipZ), new THREE.Vector3(...kn.eye));
      parts[parts.length - 1].info = { dims: `Tâm–tâm ${new THREE.Vector3(0, tipY[sx], tipZ).distanceTo(new THREE.Vector3(...kn.eye)).toFixed(0)} mm, ty ren M8 dài ${tr.userData.rodLen.toFixed(0)} mm (ăn ren ${RE.thread} mm mỗi đầu)`, note: 'Rotin một đầu ren trái một đầu ren phải: vặn ty ren để chỉnh độ chụm, rồi siết 2 đai ốc hãm.' };
      // M8 bolt through the steering-arm eye from the top, rod end under the arm (rotates with the knuckle)
      const screw = hw('knuckle', at(buttonScrew(8, 30), kn.eye[0], K.armY + K.armT / 2, kn.eye[2]), [sx * 120, -60, 0], 'Vít đầu dù M8×30 + đai ốc khoá (bắt rotin vào tay đòn; đầu thấp để lọt dưới thanh 2020)');
      const nut = hw('knuckle', at(hexNut(8, true), kn.eye[0], eyeY - RE.B / 2 - 1, kn.eye[2]), [sx * 120, -120, 0]);
      retain(`knuckle${sx}`, screw);
      retain(screw.id, nut);
      connect('horn', `tierod${sx}`, {
        kind: 'spherical', label: 'Rotin → tay servo', anchor: [0, tipY[sx], tipZ], requires: [hornBolt.id],
      });
      connect(`knuckle${sx}`, `tierod${sx}`, {
        kind: 'spherical', label: 'Rotin → cam lái', anchor: kn.eye, requires: [screw.id, nut.id],
      });
    }
  }

  // ============================================================ WHEELS (rotating parts, simulated as separate bodies)
  for (const sx of [-1, 1]) {
    const w = hubMotorWheel(sx);
    w.scale.setScalar(1000);
    add({
      id: `wheel${sx}`, name: `Motor bánh hub Ø160 trục 1 bên, kiểu xe cân bằng 36V 350W (${sx > 0 ? 'trái' : 'phải'})`, group: 'wheel', side: sx,
      obj: at(w, sx * V.hubX, Y.axle, 0), explode: [sx * 180, -100, 0], massKg: S.hub.mass, parent: 'knuckle',
    });
  }

  for (const sx of [-1, 1]) {
    connect(`kaxle${sx}`, `wheel${sx}`, {
      kind: 'revolute', label: 'Ổ bi motor bánh', axis: [1, 0, 0], anchor: [sx * V.hubX, Y.axle, 0],
    });
  }

  return { parts, connections, plates: [uBackDef, uEarDef, trayDef].filter(Boolean) };
}

/** Group parts' hardware into a counted BOM. */
export function billOfMaterials(parts) {
  const map = new Map();
  for (const p of parts) {
    if (p.detailOnly) continue;
    const key = p.hardware ? p.name : p.name.replace(/ \((trái|phải|trước|sau)\)$/, '').replace(/ (trái|phải)( —.*)?$/, '$2');
    const e = map.get(key) ?? { name: key, qty: 0, massKg: 0, hardware: !!p.hardware };
    e.qty += 1;
    e.massKg += p.massKg ?? 0;
    map.set(key, e);
  }
  return [...map.values()].sort((a, b) => a.hardware - b.hardware || b.massKg - a.massKg);
}

export { ALU_DENSITY };
