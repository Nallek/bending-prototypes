// Unified input: keyboard + mouse + gamepad (standard mapping), with auto device switching.
// Usage:
//   const input = new Input(canvas);
//   each frame: input.update(); ...read state...; input.endFrame();

export const PAD = {
  A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7,
  BACK: 8, START: 9, LS: 10, RS: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15,
};

export const PAD_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'Back', 'Start', 'LS', 'RS', 'D↑', 'D↓', 'D←', 'D→'];

function radialDeadzone(x, y, dz = 0.15) {
  const m = Math.hypot(x, y);
  if (m < dz) return { x: 0, y: 0, mag: 0 };
  const scaled = Math.min(1, (m - dz) / (1 - dz));
  return { x: (x / m) * scaled, y: (y / m) * scaled, mag: scaled };
}

export class Input {
  constructor(element) {
    this.el = element;
    this.keys = new Set();
    this.keysPressed = new Set();
    this.keysReleased = new Set();

    this.mouse = {
      x: 0, y: 0,            // client px
      ndcX: 0, ndcY: 0,      // -1..1
      dx: 0, dy: 0,          // movement this frame (px, works under pointer lock)
      wheel: 0,              // wheel this frame (+ = scrolled toward user / down)
      buttons: [false, false, false],
      pressed: [false, false, false],
      released: [false, false, false],
    };
    this._mdx = 0; this._mdy = 0; this._wheel = 0;

    this.pad = {
      connected: false,
      id: '',
      lx: 0, ly: 0, rx: 0, ry: 0, lmag: 0, rmag: 0,
      lt: 0, rt: 0,
      buttons: new Array(17).fill(false),
      pressed: new Array(17).fill(false),
      released: new Array(17).fill(false),
    };
    this._padIndex = -1;
    this._gp = null;

    this.activeDevice = 'kbm'; // 'kbm' | 'pad'
    this._deviceListeners = [];
    this.pointerLocked = false;

    this._bind();
  }

  _setDevice(d) {
    if (this.activeDevice !== d) {
      this.activeDevice = d;
      for (const fn of this._deviceListeners) fn(d);
    }
  }
  onDeviceChange(fn) { this._deviceListeners.push(fn); }

  _bind() {
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      this.keysPressed.add(e.code);
      this._setDevice('kbm');
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.keysReleased.add(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouse.buttons = [false, false, false];
    });
    const el = this.el;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      const r = el.getBoundingClientRect();
      this.mouse.ndcX = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.mouse.ndcY = -((e.clientY - r.top) / r.height) * 2 + 1;
      this._mdx += e.movementX || 0; this._mdy += e.movementY || 0;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) this._setDevice('kbm');
    });
    el.addEventListener('mousedown', (e) => {
      if (e.button > 2) return;
      this.mouse.buttons[e.button] = true;
      this.mouse.pressed[e.button] = true;
      this._setDevice('kbm');
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button > 2) return;
      if (this.mouse.buttons[e.button]) this.mouse.released[e.button] = true;
      this.mouse.buttons[e.button] = false;
    });
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      // normalise: one notch ~ 1
      const d = e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100;
      this._wheel += d;
      this._setDevice('kbm');
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === el;
    });
    window.addEventListener('gamepadconnected', (e) => {
      if (this._padIndex < 0) this._padIndex = e.gamepad.index;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index === this._padIndex) this._padIndex = -1;
    });
  }

  requestPointerLock() {
    if (document.pointerLockElement !== this.el && this.el.requestPointerLock) {
      try {
        const p = this.el.requestPointerLock({ unadjustedMovement: true });
        if (p && p.catch) p.catch(() => { try { this.el.requestPointerLock(); } catch (_) {} });
      } catch (_) { try { this.el.requestPointerLock(); } catch (_) {} }
    }
  }
  exitPointerLock() { if (document.pointerLockElement) document.exitPointerLock(); }

  _pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = this._padIndex >= 0 ? pads[this._padIndex] : null;
    if (!gp) { for (const p of pads) { if (p && p.connected) { gp = p; this._padIndex = p.index; break; } } }
    const P = this.pad;
    if (!gp) {
      P.connected = false; this._gp = null;
      for (let i = 0; i < P.buttons.length; i++) { P.released[i] = P.buttons[i]; P.pressed[i] = false; P.buttons[i] = false; }
      P.lx = P.ly = P.rx = P.ry = P.lt = P.rt = P.lmag = P.rmag = 0;
      return;
    }
    this._gp = gp;
    P.connected = true; P.id = gp.id;
    const ax = gp.axes;
    const L = radialDeadzone(ax[0] || 0, ax[1] || 0, 0.16);
    const R = radialDeadzone(ax[2] || 0, ax[3] || 0, 0.16);
    P.lx = L.x; P.ly = L.y; P.lmag = L.mag;
    P.rx = R.x; P.ry = R.y; P.rmag = R.mag;
    let any = L.mag > 0.2 || R.mag > 0.2;
    for (let i = 0; i < P.buttons.length; i++) {
      const b = gp.buttons[i];
      const down = b ? (b.pressed || b.value > 0.5) : false;
      P.pressed[i] = down && !P.buttons[i];
      P.released[i] = !down && P.buttons[i];
      P.buttons[i] = down;
      if (down) any = true;
    }
    const tv = (i) => { const b = gp.buttons[i]; if (!b) return 0; const v = b.value; return v < 0.04 ? 0 : v; };
    P.lt = tv(PAD.LT); P.rt = tv(PAD.RT);
    if (P.lt > 0.1 || P.rt > 0.1) any = true;
    if (any) this._setDevice('pad');
  }

  update() {
    this.mouse.dx = this._mdx; this.mouse.dy = this._mdy; this.mouse.wheel = this._wheel;
    this._mdx = 0; this._mdy = 0; this._wheel = 0;
    this._pollPad();
  }

  endFrame() {
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.mouse.pressed = [false, false, false];
    this.mouse.released = [false, false, false];
  }

  // ---- convenience ----
  key(code) { return this.keys.has(code); }
  keyPressed(code) { return this.keysPressed.has(code); }
  keyReleased(code) { return this.keysReleased.has(code); }
  btn(i) { return this.pad.buttons[i]; }
  btnPressed(i) { return this.pad.pressed[i]; }
  btnReleased(i) { return this.pad.released[i]; }

  /** Combined planar move intent from WASD + left stick. x = right, y = forward. Magnitude <= 1. */
  moveVector() {
    let x = 0, y = 0;
    if (this.key('KeyW')) y += 1;
    if (this.key('KeyS')) y -= 1;
    if (this.key('KeyD')) x += 1;
    if (this.key('KeyA')) x -= 1;
    const km = Math.hypot(x, y);
    if (km > 1) { x /= km; y /= km; }
    x += this.pad.lx; y += -this.pad.ly;
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y };
  }

  /** Rumble (no-op if unsupported). strong/weak 0..1 */
  rumble(strong = 0.5, weak = 0.5, ms = 120) {
    const gp = this._gp;
    if (!gp) return;
    const act = gp.vibrationActuator;
    if (act && act.playEffect) {
      act.playEffect(act.type || 'dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak) }).catch(() => {});
    } else if (gp.hapticActuators && gp.hapticActuators[0]) {
      try { gp.hapticActuators[0].pulse(Math.max(strong, weak), ms); } catch (_) {}
    }
  }
}
