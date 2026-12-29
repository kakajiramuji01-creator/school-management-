// Keyboard, gamepad and on-screen touch buttons, merged into one input state.

const KEY_ACTIONS = {
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'gas', KeyW: 'gas',
  ArrowDown: 'brake', KeyS: 'brake', Space: 'brake',
};
// These fire once per press.
const KEY_EDGES = { KeyR: 'repair', KeyC: 'camera', Escape: 'pause', KeyP: 'pause', KeyM: 'sound' };

export function createInput() {
  const held = new Set();
  const edges = { repair: false, camera: false, pause: false, sound: false };
  let prevButtons = [];

  addEventListener('keydown', (e) => {
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    if (e.repeat) return;
    if (KEY_ACTIONS[e.code]) held.add(KEY_ACTIONS[e.code]);
    if (KEY_EDGES[e.code]) edges[KEY_EDGES[e.code]] = true;
  });
  addEventListener('keyup', (e) => {
    if (KEY_ACTIONS[e.code]) held.delete(KEY_ACTIONS[e.code]);
  });
  addEventListener('blur', () => held.clear());

  // Touch buttons: <button data-k="left"> etc.
  for (const btn of document.querySelectorAll('[data-k]')) {
    const k = btn.dataset.k;
    const down = (e) => {
      e.preventDefault();
      if (k in edges) edges[k] = true;
      else held.add(k);
    };
    const up = () => held.delete(k);
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointerleave', up);
    btn.addEventListener('pointercancel', up);
  }

  function readGamepad() {
    const pad = (navigator.getGamepads?.() ?? []).find((p) => p && p.connected);
    if (!pad) return { steer: 0, throttle: 0, brake: 0 };
    const b = pad.buttons;
    const pressed = (i) => (b[i]?.pressed ? 1 : 0);
    // A (0) = repair, Start (9) = pause, Y (3) = camera. Edge-detect them.
    const edge = (i) => pressed(i) && !prevButtons[i];
    if (edge(0)) edges.repair = true;
    if (edge(3)) edges.camera = true;
    if (edge(9)) edges.pause = true;
    prevButtons = b.map((x) => !!x?.pressed);
    const x = pad.axes[0] ?? 0;
    return {
      steer: Math.abs(x) > 0.15 ? x : 0,
      throttle: b[7]?.value ?? 0, // RT
      brake: b[6]?.value ?? 0, // LT
    };
  }

  return {
    /** Call once per frame. Returns held controls plus one-shot events. */
    read() {
      const gp = readGamepad();
      const steer = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0) + gp.steer;
      const out = {
        steer: Math.max(-1, Math.min(1, steer)),
        throttle: Math.max(held.has('gas') ? 1 : 0, gp.throttle),
        brake: Math.max(held.has('brake') ? 1 : 0, gp.brake),
        repair: edges.repair,
        camera: edges.camera,
        pause: edges.pause,
        sound: edges.sound,
      };
      edges.repair = edges.camera = edges.pause = edges.sound = false;
      return out;
    },
  };
}
