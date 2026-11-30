/**
 * Single source of truth for the drive-module + stroller-mount design. All dimensions in mm.
 *
 * RULE: every part is either bought ready-made (hardware store / Shopee / kart kit / scooter spares),
 * laser-cut from the DXF in drawings/ (order online, no machining), or welded by a local welding shop.
 * No milling or turning.
 *
 * Assembly frame "A": origin = front-leg plane / module centre at ground level, +Y up, +Z = stroller forward, +X = left.
 * Heights below are world heights above the ground when the stroller stands level.
 *
 *   190      leg bottoms stand on top of the 2020 cross bar (held by a steel L bracket + rubber pipe clamp)
 *   170–190  2020 cross bar (fixed to the stroller)
 *   150–170  2020 module frame, bolted straight under the cross bar with corner brackets
 *   147–150  3 mm aluminium tray (laser cut) under the frame; battery + controller sit on it (150–210), servo hangs below
 *   88–150   2020 kingpin posts; kart U brackets bolted to their outer slot, kingpin at 118
 *   96.5     kingpin / kit stub, lying straight on top of the motor axle
 *   80       hub-motor axle (one-sided, Ø16), tied to the stub by 2 M6 U-bolts
 *
 * MEASURE YOUR STROLLER: legD, legSpacing, legBottomY (with the casters removed).
 */
export const SPEC = {
  // ---- stroller (measure!) ----
  legD: 22, // front leg tube outer diameter
  legSpacing: 420, // centre-to-centre of the two front legs
  legBottomY: 190, // leg bottom height when the stroller stands level on its rear wheels + module

  // ---- the real stroller (Joie Litetrax 4 class). Frame A: z = 0 at the front-leg bottoms, y = ground.
  // Published: open 930 L × 594 W × 1030 H, ≈ 10 kg. Everything marked (ước lượng) is estimated from photos — MEASURE.
  stroller: {
    mass: 10, L: 930, W: 594, H: 1030,
    casterH: 190, // (ước lượng) ground → leg bottom with the ORIGINAL front casters fitted
    frontWheelD: 160, casterTrail: 45, // (ước lượng)
    rearAxleZ: -620, rearWheelD: 240, rearWheelW: 45, rearTrack: 545, // (ước lượng)
    legTopZ: -150, legTopY: 560, // (ước lượng) front leg runs up/back from its bottom to the side hinge
    hingeX: 262, // (ước lượng) half width of the side frames at the hinge
    handleZ: -790, handleY: 1030, handleW: 470, // push handle (top of the stroller)
    seat: { zFront: -40, yFront: 430, zBack: -330, yBack: 390, w: 330 }, // (ước lượng)
    back: { zTop: -470, yTop: 790 }, // (ước lượng) backrest top
    footrest: { z: 25, y: 300, w: 300 }, // (ước lượng)
    bumper: { z: -30, y: 610 }, // (ước lượng)
    basket: { zFront: -70, zRear: -560, yBot: 140, yTop: 330, w: 380 }, // (ước lượng) — đo đáy giỏ!
    child: { z: -200, y: 540 }, // CoM of a seated toddler (ước lượng)
  },

  // ---- 2020 extrusion ----
  P: 20,
  slotW: 6,

  // ---- stroller side ----
  bar: { len: 600 }, // cross bar, top = legBottomY; long enough that the L brackets outboard of the legs sit fully on it
  // per leg: galvanised steel L bracket 50×50×40×4 (hardware store) on the bar top, outboard of the leg;
  // rubber-lined pipe clamp Ø22 with M8 boss (plumbing "cùm treo ống") bolted through the bracket's vertical leg
  legMount: { lw: 40, lh: 50, ll: 50, lt: 4, clampY: 28, ringW: 20, ringT: 2, boss: 12 },

  // ---- module frame ----
  // frame sits forward of the legs (z 0): the stroller's basket starts right behind the legs
  rails: { frontZ: 190, rearZ: -50 }, // front rail sits at the tray's front edge: the tray is framed all round
  tray: { w: 360, d: 265, t: 3, z: 67.5 }, // z −65…200, under the 2020 frame; battery + controller sit ON it, inside the frame
  battery: { w: 200, d: 80, h: 60, mass: 1.3, z: 138 }, // on top of the tray, between the servo and the front rail
  controller: { w: 120, d: 40, h: 30, mass: 0.25, x: 110, z: 40 }, // on top of the tray, beside the servo

  // ---- steering: go-kart knuckle kit + big RC servo with a centre horn (RC-car style) ----
  rack: {
    sideX: 195, // side rails (and posts)
    postBotY: 69,
    // kingpin height = motor axle (80) + 8 + 8.5: the kit stub lies straight on top of the motor axle
    kingpinX: 233, tubeY: 96.5, tubeOD: 22, tubeLen: 41, earT: 3, earW: 50, earGap: 44,
    uBaseX: 205, // outer face of the post = back of the U bracket
    stubD: 17, // kit stub axle, cut to 15 mm and welded to the vertical plate
    // Kit knuckles are mounted UPSIDE DOWN and swapped left↔right so the steering arms point FORWARD
    // (keeps the space behind the legs free for the basket). Arm sits armOffset below the stub on the kit → above it here.
    armLen: 85, armOffset: 18, armT: 4, armDir: 1,
    hubX: 332, // motor axle starts outboard of the lower kingpin ear
    steerMaxDeg: 35,
    wheelbase: 620, // rear axle → front axle (stroller rear axle z = −300, legs at +320)
  },
  // DSSERVO DS5180 (80 kg·cm @ 8.4 V, 180°, 18T spline), shaft DOWN, ears bolted straight under the battery tray,
  // body up through a cut-out in the tray (between the front cross rail and the stroller's cross bar).
  // Aluminium 18T horn (+ 18T servo saver) pointing BACK; both tie rods share the horn tip.
  // Kit steering arms are square to the stub (point straight forward here), so Ackermann can only come from the
  // linkage: with the horn tip 75 mm behind the arm-eye line (near the axle) the outer wheel is within ~0.5° of ideal.
  // bodyDir −1: servo body lies behind the shaft.
  servo: {
    torqueNm: 7.85, volt: 8.4, spline: 18, hornR: 65, hornT: 5, shaftZ: 80, hornDir: -1, bodyDir: -1, mass: 0.158,
    // from the manufacturer CAD (cad/DS5160SSG.stp) + drawing (cad/DS5160SSG-drawing.pdf), CAD frame, mm
    cad: { bodyL: 65, bodyW: 30, holeL: 75, holeW: 17, shaftX: 19.5, flangeY: -0.5, earT: 2.5, yBot: -31.5, yTop: 17.5, splineTop: 23.7 },
  },
  
  // ---- wheel: 16 cm one-sided hub motor (hoverboard / balance-scooter type), axle + cable on the inboard side ----
  hub: { r: 80, halfW: 27, shellR: 62, shellHalfW: 22, axleD: 16, axleOut: 50, mass: 2.8 },
  // motor axle tied straight to the kit stub lying on top of it: 2 bought U-bolts M6 (inner width 20, "ống phi 21")
  // around both rods, with the flat plate they come with on top of the stub
  axleUBolt: { d: 6, inner: 20, pitchX: 25, gap: 3, plate: { l: 20, w: 40, t: 5 } },
};

// derived heights (mm, world)
const S = SPEC;
S.y = {};
S.y.legBottom = S.legBottomY;
S.y.barTop = S.legBottomY;
S.y.barBot = S.y.barTop - S.P;
S.y.railTop = S.y.barBot;
S.y.railBot = S.y.railTop - S.P;
S.rack.armY = S.rack.tubeY + S.rack.armOffset; // knuckle upside down → arm above the stub
S.rails.sideLen = S.rails.frontZ - S.rails.rearZ - S.P; // side rails fit BETWEEN the cross rails
S.rails.midZ = (S.rails.frontZ + S.rails.rearZ) / 2;
S.y.trayBot = S.y.railBot - S.tray.t;
S.y.axle = S.hub.r;
S.y.batteryBot = S.y.trayBot - S.battery.h;

export const ALU_DENSITY = 2.7e-6; // kg / mm³
export const STEEL_DENSITY = 7.85e-6;
export const PROFILE_2020_KG_PER_MM = 0.5e-3;
