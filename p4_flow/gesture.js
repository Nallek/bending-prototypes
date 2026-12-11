// Hand-space gesture capture + classifier (pure JS, no THREE dependency → unit-testable in node).
//
// Hand space: unit circle, x = right, y = up, (0,0) = centre of the hand circle.
//   KBM : mouse deltas move the hand (pointer-locked raw deltas, or cursor deltas when unlocked);
//         springs back to centre after ~0.6 s idle.
//   Pad : right-stick deflection IS the hand position.
//
// Strokes:
//   * Shaped stroke: hold LMB / RT, draw, release.  (KBM: hitting the rim fast in a straight line
//     auto-commits, so you can keep LMB held and hammer strikes; return toward centre to re-arm.)
//   * Quick flick : no button — snap the hand outward from near the centre fast (> 8 u/s).
//
// classify(points) → { type, dir, power, straight, turn, chord, cx, cy, avg, peak, T, L, path, flick, reason }
//   THRUST (straight up) · SLAM (straight/curved down) · HOOK (horizontal arc or line, dir ±1)
//   RISING SWEEP (curved, ends clearly higher) · CIRCLE (≥ 290° total turning, dir +1 = clockwise)

export const T = { THRUST: 'THRUST', SLAM: 'SLAM', HOOK: 'HOOK', RISING: 'RISING SWEEP', CIRCLE: 'CIRCLE' };
const TAU = Math.PI * 2;
export const wrap = (a) => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function pathLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

export function resample(pts, step) {
  const out = [{ x: pts[0].x, y: pts[0].y, t: pts[0].t }];
  let acc = 0, px = pts[0].x, py = pts[0].y, pt = pts[0].t;
  for (let i = 1; i < pts.length; i++) {
    const qx = pts[i].x, qy = pts[i].y, qt = pts[i].t;
    let d = Math.hypot(qx - px, qy - py);
    while (d > 0 && acc + d >= step) {
      const k = (step - acc) / d;
      px += (qx - px) * k; py += (qy - py) * k; pt += (qt - pt) * k;
      out.push({ x: px, y: py, t: pt });
      d = Math.hypot(qx - px, qy - py); acc = 0;
    }
    acc += d; px = qx; py = qy; pt = qt;
  }
  const last = pts[pts.length - 1], lo = out[out.length - 1];
  if (Math.hypot(last.x - lo.x, last.y - lo.y) > step * 0.3) out.push({ x: last.x, y: last.y, t: last.t });
  return out;
}

/** drop stationary samples at the start / end (pressing then waiting must not lower the stroke speed) */
export function trimStill(pts, eps = 0.03) {
  if (pts.length < 3) return pts;
  const p0 = pts[0], pe = pts[pts.length - 1];
  let a = 0, b = pts.length - 1;
  while (a < pts.length - 1 && Math.hypot(pts[a + 1].x - p0.x, pts[a + 1].y - p0.y) < eps) a++;
  while (b > a + 1 && Math.hypot(pts[b - 1].x - pe.x, pts[b - 1].y - pe.y) < eps) b--;
  return pts.slice(a, b + 1);
}

/**
 * Stick "lead-in" removal: a stick stroke always starts at the centre, so a rim-traced arc would include
 * a straight centre→rim segment. If the stroke starts near the centre, goes straight out to the rim and
 * then travels a long way along the rim, drop that lead-in so the classifier sees only the rim arc.
 */
export function stripLeadIn(pts) {
  if (pts.length < 5) return pts;
  const r0 = Math.hypot(pts[0].x, pts[0].y);
  if (r0 > 0.35) return pts;
  let k = -1;
  for (let i = 1; i < pts.length; i++) if (Math.hypot(pts[i].x, pts[i].y) > 0.8) { k = i; break; }
  if (k < 1) return pts;
  const lead = pts.slice(0, k + 1);
  const leadL = pathLength(lead);
  const leadChord = Math.hypot(pts[k].x - pts[0].x, pts[k].y - pts[0].y);
  if (leadL < 1e-4 || leadChord / leadL < 0.9) return pts;
  const rest = pts.slice(k);
  const restL = pathLength(rest);
  if (restL < 1.0) return pts;
  let meanR = 0; for (const p of rest) meanR += Math.hypot(p.x, p.y); meanR /= rest.length;
  return meanR > 0.7 ? rest : pts;
}

/**
 * Wind-up removal: "pull back, then punch" → keep only the punch. The final swing starts at the sample
 * farthest from the end point; if what came before is short (< 45 % of the path) and the swing itself is
 * straight, drop the back-swing.
 */
export function stripWindup(pts) {
  if (pts.length < 5) return pts;
  const e = pts[pts.length - 1];
  let m = 0, md = -1;
  for (let i = 0; i < pts.length; i++) { const d = Math.hypot(pts[i].x - e.x, pts[i].y - e.y); if (d > md) { md = d; m = i; } }
  if (m < 1) return pts;
  const pre = pathLength(pts.slice(0, m + 1)), total = pathLength(pts);
  const swing = pts.slice(m);
  const sL = pathLength(swing);
  if (pre < 0.08 || pre > 0.45 * total || sL < 0.4) return pts;
  return md / sL > 0.8 ? swing : pts;
}

export function classify(rawPts, { flick = false } = {}) {
  const pts = rawPts;
  const n = pts.length;
  const base = { type: null, dir: 0, power: 0, flick, L: 0, T: 0, chord: 0, cx: 0, cy: 0, straight: 0, turn: 0, avg: 0, peak: 0, path: [] };
  if (n < 2) return { ...base, reason: 'no motion' };
  const L = pathLength(pts);
  const Tm = Math.max(0.03, pts[n - 1].t - pts[0].t);
  const cx = pts[n - 1].x - pts[0].x, cy = pts[n - 1].y - pts[0].y;
  const chord = Math.hypot(cx, cy);
  const straight = L > 1e-6 ? chord / L : 0;
  // peak speed over windows ≥ 30 ms (robust to sample jitter)
  let peak = 0;
  for (let i = 1; i < n; i++) {
    let j = i - 1;
    while (j > 0 && pts[i].t - pts[j].t < 0.03) j--;
    const dt = pts[i].t - pts[j].t;
    if (dt > 1e-4) peak = Math.max(peak, Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) / Math.max(dt, 0.016));
  }
  const avg = L / Tm;
  peak = Math.max(peak, avg);
  const rs = L > 0.05 ? resample(pts, 0.05) : pts;
  let turn = 0;
  for (let i = 2; i < rs.length; i++) {
    const a1 = Math.atan2(rs[i - 1].y - rs[i - 2].y, rs[i - 1].x - rs[i - 2].x);
    const a2 = Math.atan2(rs[i].y - rs[i - 1].y, rs[i].x - rs[i - 1].x);
    turn += wrap(a2 - a1);
  }
  const step = Math.max(0.05, L / 22);
  const path = (L > step ? resample(pts, step) : pts).map((p) => ({ x: p.x, y: p.y }));
  // stroke speed → power (0.2 .. 1)
  const sp = 0.6 * avg + 0.24 * peak;
  const power = 0.2 + 0.8 * clamp((sp - 0.8) / 7, 0, 1);
  const info = { ...base, L, T: Tm, chord, cx, cy, straight, turn, avg, peak, path, power };
  if (L < 0.3) return { ...info, power: 0, reason: 'too small (draw bigger)' };
  const ang = Math.atan2(cy, cx) * 180 / Math.PI;
  let type, dir = 0;
  if (Math.abs(turn) >= 290 * Math.PI / 180 && L > 1.2) {
    type = T.CIRCLE; dir = turn < 0 ? 1 : -1;            // clockwise (on screen) = +1
  } else if (straight >= 0.8 && Math.abs(turn) < 1.25) {
    if (ang >= 50 && ang <= 130) type = T.THRUST;
    else if (ang <= -50 && ang >= -130) type = T.SLAM;
    else { type = T.HOOK; dir = cx > 0 ? 1 : -1; }
  } else {
    if (chord < 0.3) return { ...info, reason: 'unclear — stroke ends where it began' };
    if (ang > 30 && ang < 150) { type = T.RISING; dir = Math.abs(cx) > 0.25 * chord ? Math.sign(cx) : 0; }
    else if (ang < -40 && ang > -140) type = T.SLAM;
    else { type = T.HOOK; dir = cx > 0 ? 1 : -1; }
  }
  return { ...info, type, dir };
}

export function gestureLabel(g) {
  if (!g || !g.type) return '?';
  switch (g.type) {
    case T.THRUST: return '↑ THRUST';
    case T.SLAM: return '↓ SLAM';
    case T.HOOK: return g.dir > 0 ? 'HOOK →' : '← HOOK';
    case T.RISING: return g.dir > 0 ? 'RISING SWEEP ↗' : g.dir < 0 ? '↖ RISING SWEEP' : 'RISING SWEEP ↑';
    case T.CIRCLE: return g.dir > 0 ? 'CIRCLE ↻' : 'CIRCLE ↺';
  }
  return g.type;
}

export class HandSpace {
  constructor() {
    this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.speed = 0;
    this.sens = 1 / 230;          // hand units per mouse px
    this.flicksEnabled = true;
    this.drawing = false; this.rearm = false;
    this.pts = []; this.L = 0; this.rtPeak = 0;
    this.flick = null; this.flickCd = 0; this.pending = null;
    this.idle = 0; this.turnAccum = 0;
    this._lastMouse = null; this._lastT = performance.now() / 1000; this._lsp = 0;
    this.device = 'kbm';
    this.trails = [];             // committed strokes for the HUD: { pts, t0, g }
    this.onStroke = null;
  }
  now() { return performance.now() / 1000; }

  update(I, blocked = false) {
    const t = this.now();
    let dt = Math.min(0.05, t - this._lastT); this._lastT = t;
    if (dt <= 0) dt = 1e-3;
    if (this.flickCd > 0) this.flickCd -= dt;
    const px = this.x, py = this.y;
    const pad = I.activeDevice === 'pad';
    this.device = pad ? 'pad' : 'kbm';
    const drawHeld = !blocked && (I.mouse.buttons[0] || I.pad.rt > 0.3);
    if (pad) {
      const k = Math.min(1, dt * 45);
      this.x += (I.pad.rx - this.x) * k; this.y += (-I.pad.ry - this.y) * k;
      this._lastMouse = null;
    } else {
      let dx = 0, dy = 0;
      if (I.pointerLocked) { dx = I.mouse.dx; dy = I.mouse.dy; this._lastMouse = null; }
      else {
        if (this._lastMouse) { dx = I.mouse.x - this._lastMouse.x; dy = I.mouse.y - this._lastMouse.y; }
        this._lastMouse = { x: I.mouse.x, y: I.mouse.y };
      }
      if (blocked) { dx = 0; dy = 0; }
      this.x += dx * this.sens; this.y -= dy * this.sens;
      this.idle = Math.abs(dx) + Math.abs(dy) > 0.5 ? 0 : this.idle + dt;
      if (this.rearm || (!this.drawing && this.idle > 0.6)) {
        const k = Math.min(1, dt * (this.rearm ? 9 : 5));
        this.x -= this.x * k; this.y -= this.y * k;
      }
    }
    let r = Math.hypot(this.x, this.y);
    if (r > 1) { this.x /= r; this.y /= r; r = 1; }
    const ivx = (this.x - px) / dt, ivy = (this.y - py) / dt;
    const sp = Math.hypot(ivx, ivy);
    if (sp > 1.2 && this._lsp > 1.2) this.turnAccum += Math.abs(wrap(Math.atan2(ivy, ivx) - Math.atan2(this.vy, this.vx)));
    this.vx = ivx; this.vy = ivy; this._lsp = sp; this.speed = sp;

    // ---- shaped strokes ----
    if (drawHeld && !this.drawing) {
      this.drawing = true; this.rearm = false; this.pending = null; this.flick = null;
      this.pts = [{ x: this.x, y: this.y, t }]; this.L = 0; this.rtPeak = I.pad.rt;
    } else if (this.drawing && drawHeld) {
      this.rtPeak = Math.max(this.rtPeak, I.pad.rt);
      if (this.rearm) {
        if (r < 0.7) { this.rearm = false; this.pts = [{ x: this.x, y: this.y, t }]; this.L = 0; }
      } else {
        const lp = this.pts[this.pts.length - 1];
        this.L += Math.hypot(this.x - lp.x, this.y - lp.y);
        this.pts.push({ x: this.x, y: this.y, t });
        if (this.pts.length > 400) this.pts.shift();
        // KBM: fast straight stroke that hits the rim auto-commits (keep LMB held to chain)
        if (!pad) {
          if (!this.pending && r > 0.97 && sp > 4.5 && this.L > 0.6) {
            const p0 = this.pts[0];
            if (Math.hypot(this.x - p0.x, this.y - p0.y) / this.L > 0.85) this.pending = { t, idx: this.pts.length, L: this.L };
          }
          if (this.pending && t - this.pending.t > 0.07) {
            if (this.L - this.pending.L < 0.3) { this._commit(this.pts.slice(0, this.pending.idx), false); this.rearm = true; }
            this.pending = null;
          }
        }
      }
    } else if (this.drawing && !drawHeld) {
      this.drawing = false;
      if (!this.rearm && this.pts.length > 1) this._commit(this.pts, false);
      this.pts = []; this.rearm = false; this.pending = null;
    }

    // ---- quick flicks (no button) ----
    if (!this.drawing && this.flicksEnabled && !blocked) {
      const r0 = Math.hypot(px, py);
      const vr = r > 1e-4 ? (this.x * ivx + this.y * ivy) / r : 0;
      if (!this.flick) {
        if (sp > 5 && vr > 0.6 * sp && r0 < 0.5 && this.flickCd <= 0) {
          this.flick = { pts: [{ x: px, y: py, t: t - dt }, { x: this.x, y: this.y, t }], peak: sp, t0: t };
        }
      } else {
        const f = this.flick;
        f.pts.push({ x: this.x, y: this.y, t }); f.peak = Math.max(f.peak, sp);
        if (r >= 0.95 || sp < 2.5 || vr < 0 || t - f.t0 > 0.3) {
          if (f.peak > 8 && pathLength(f.pts) > 0.45) { this._commit(f.pts, true); this.flickCd = 0.18; }
          this.flick = null;
        }
      }
    } else this.flick = null;
  }

  _commit(raw, flick) {
    let pts = trimStill(raw);
    pts = stripLeadIn(pts);
    if (!flick) pts = stripWindup(pts);
    const g = classify(pts, { flick });
    g.rtPeak = this.rtPeak; g.device = this.device;
    this.trails.push({ pts: pts.map((p) => ({ x: p.x, y: p.y })), t0: this.now(), g });
    if (this.trails.length > 5) this.trails.shift();
    if (this.onStroke) this.onStroke(g);
    return g;
  }

  /** test helper: feed a synthetic path (array of {x,y}) drawn over `dur` seconds */
  inject(points, dur = 0.25, flick = false, rt = 0) {
    const t0 = this.now();
    const pts = points.map((p, i) => ({ x: p.x, y: p.y, t: t0 + (dur * i) / Math.max(1, points.length - 1) }));
    this.rtPeak = rt;
    return this._commit(pts, flick);
  }
}

/** canonical shapes (used by the test API and the in-game tutorial ghost) */
export function shapePath(name, n = 24) {
  const out = [];
  const arc = (a0, a1, rx, ry, ox = 0, oy = 0) => { for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * (i / n); out.push({ x: ox + Math.cos(a) * rx, y: oy + Math.sin(a) * ry }); } };
  const line = (x0, y0, x1, y1) => { for (let i = 0; i <= n; i++) { const k = i / n; out.push({ x: x0 + (x1 - x0) * k, y: y0 + (y1 - y0) * k }); } };
  switch (name) {
    case 'thrust': line(0.02, -0.35, -0.02, 0.95); break;
    case 'slam': line(0, 0.4, 0.03, -0.95); break;
    case 'hookR': arc(Math.PI * 0.95, Math.PI * 0.05, 0.85, 0.55, 0, 0.05); break;
    case 'hookL': arc(Math.PI * 0.05, Math.PI * 0.95, 0.85, 0.55, 0, 0.05); break;
    case 'flatR': line(-0.5, 0.05, 0.95, 0.1); break;
    case 'risingR': arc(-Math.PI * 0.75, Math.PI * 0.2, 0.75, 0.8, -0.05, -0.05); break; // under & up the right side
    case 'risingL': arc(-Math.PI * 0.25, Math.PI * 0.8, 0.75, 0.8, 0.05, -0.05); break;
    case 'circleCW': arc(Math.PI / 2, Math.PI / 2 - TAU * 1.05, 0.7, 0.7); break;
    case 'circleCCW': arc(Math.PI / 2, Math.PI / 2 + TAU * 1.05, 0.7, 0.7); break;
    case 'rimHookR': line(0, 0, -0.95, 0); arc(Math.PI, 0, 0.97, 0.97); break;          // stick style: lead-in + rim arc
    case 'windupThrust': line(0, 0, 0, -0.9); line(0, -0.9, 0.02, 0.95); break;        // pull down, then long thrust
    default: line(0, 0, 0, 0.9);
  }
  return out;
}
