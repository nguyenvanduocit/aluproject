import { clamp } from './util.js';

/**
 * Remote-control input: keyboard, gamepad (left stick, RT/LT), on-screen joystick.
 * Throttle/steer are slew-rate limited like a real RC ESC so the drivetrain isn't shock-loaded.
 */
export function createInput(hotkeys) {
  const keys = new Set();
  addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (!e.repeat && hotkeys[k]) hotkeys[k]();
    keys.add(k);
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());

  // on-screen joystick
  const joy = document.getElementById('joy');
  const knob = document.getElementById('joy-knob');
  const stick = { active: false, x: 0, y: 0 };
  const moveStick = (e) => {
    const r = joy.getBoundingClientRect();
    const R = r.width / 2;
    let dx = (e.clientX - r.left - R) / R;
    let dy = (e.clientY - r.top - R) / R;
    const m = Math.hypot(dx, dy);
    if (m > 1) { dx /= m; dy /= m; }
    stick.x = dx; stick.y = dy;
    knob.style.transform = `translate(${dx * R * 0.7}px, ${dy * R * 0.7}px)`;
  };
  joy.addEventListener('pointerdown', (e) => { stick.active = true; joy.setPointerCapture(e.pointerId); moveStick(e); });
  joy.addEventListener('pointermove', (e) => stick.active && moveStick(e));
  const release = () => { stick.active = false; stick.x = stick.y = 0; knob.style.transform = ''; };
  joy.addEventListener('pointerup', release);
  joy.addEventListener('pointercancel', release);

  const out = { throttle: 0, steer: 0, brake: false };
  const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v);

  return {
    update(dt) {
      let t = 0, s = 0, brake = keys.has(' ');
      if (keys.has('w') || keys.has('arrowup')) t += 1;
      if (keys.has('s') || keys.has('arrowdown')) t -= 1;
      if (keys.has('a') || keys.has('arrowleft')) s += 1;
      if (keys.has('d') || keys.has('arrowright')) s -= 1;
      if (stick.active) { t = -stick.y; s = -stick.x; }
      const gp = navigator.getGamepads?.().find(Boolean);
      if (gp) {
        const gy = dz(-gp.axes[1]);
        const gx = dz(-gp.axes[0]);
        const trig = (gp.buttons[7]?.value ?? 0) - (gp.buttons[6]?.value ?? 0);
        if (gy || gx || trig) { t = trig || gy; s = gx; }
        if (gp.buttons[0]?.pressed) brake = true;
      }
      // slew-rate limit (ESC ramp)
      const rate = 2.5 * dt;
      out.throttle += clamp(t - out.throttle, -rate, rate);
      out.steer += clamp(s * 0.8 - out.steer, -rate * 1.5, rate * 1.5);
      out.brake = brake;
      if (brake) out.throttle = 0;
      return out;
    },
  };
}
