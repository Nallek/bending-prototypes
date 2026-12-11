// 2D canvas overlay: the hand-space circle around the character, live gesture trail, committed stroke
// labels, spin / drive / root indicators, Fire tempo ring, Air pressure ring, Water orbit pips, big flow multiplier.
const TAU = Math.PI * 2;

export class HandHUD {
  constructor() {
    const c = this.canvas = document.createElement('canvas');
    c.id = 'p4-hand';
    Object.assign(c.style, { position: 'fixed', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none' });
    const hud = document.getElementById('hud');
    document.body.insertBefore(c, hud);
    this.ctx = c.getContext('2d');
    this.cx = window.innerWidth * 0.42; this.cy = window.innerHeight * 0.55;
    this.flowShown = 1; this.pulse = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = window.innerWidth; this.h = window.innerHeight;
    this.canvas.width = Math.round(this.w * dpr); this.canvas.height = Math.round(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  _stroke(pts, cx, cy, R, color, alpha, width) {
    if (pts.length < 2) return;
    const g = this.ctx;
    g.save();
    g.globalAlpha = alpha; g.lineJoin = 'round'; g.lineCap = 'round';
    g.shadowColor = color; g.shadowBlur = 16;
    g.strokeStyle = color; g.lineWidth = width;
    g.beginPath();
    for (let i = 0; i < pts.length; i++) { const X = cx + pts[i].x * R, Y = cy - pts[i].y * R; if (i) g.lineTo(X, Y); else g.moveTo(X, Y); }
    g.stroke();
    g.shadowBlur = 0; g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = Math.max(1.5, width * 0.35); g.stroke();
    g.restore();
  }
  /** s: see main.js drawHUD() */
  draw(s) {
    const g = this.ctx, w = this.w, h = this.h;
    g.clearRect(0, 0, w, h);
    if (!s.visible) return;
    this.cx += (s.cx - this.cx) * 0.2; this.cy += (s.cy - this.cy) * 0.2;
    const cx = this.cx, cy = this.cy;
    const R = Math.round(Math.min(w, h) * 0.18);
    const col = s.color;
    // --- base disc
    g.save();
    g.beginPath(); g.arc(cx, cy, R, 0, TAU);
    g.fillStyle = s.drawing ? 'rgba(20,24,36,0.22)' : 'rgba(10,14,24,0.12)'; g.fill();
    g.lineWidth = s.drawing ? 3 : 2; g.strokeStyle = s.drawing ? col : 'rgba(255,255,255,0.38)';
    if (s.drawing) { g.shadowColor = col; g.shadowBlur = 12; }
    g.stroke(); g.shadowBlur = 0;
    g.setLineDash([4, 6]); g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.18)';
    g.beginPath(); g.arc(cx, cy, R * 0.5, 0, TAU); g.stroke(); g.setLineDash([]);
    // axis ticks + tiny labels
    g.fillStyle = 'rgba(255,255,255,0.45)'; g.font = '10px Segoe UI, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('THRUST', cx, cy - R + 11); g.fillText('SLAM', cx, cy + R - 11);
    g.fillText('HOOK', cx - R + 18, cy); g.fillText('HOOK', cx + R - 18, cy);
    g.restore();

    // --- style ring (outside the disc)
    const R2 = R + 15;
    if (s.style === 'fire' && s.tempo) {
      const T = 1.0, ang = (t) => -Math.PI / 2 + (Math.min(t, T) / T) * TAU;
      g.save(); g.lineWidth = 5; g.lineCap = 'butt';
      g.strokeStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(cx, cy, R2, 0, TAU); g.stroke();
      g.strokeStyle = 'rgba(120,255,140,0.55)'; g.beginPath(); g.arc(cx, cy, R2, ang(0.33), ang(0.62)); g.stroke();
      g.strokeStyle = 'rgba(120,190,255,0.55)'; g.beginPath(); g.arc(cx, cy, R2, ang(0.8), ang(1.0)); g.stroke();
      const since = s.tempo.since, a = ang(since);
      const onBeat = since >= 0.33 && since <= 0.62, breath = since >= 0.8;
      g.fillStyle = onBeat ? '#7dff8c' : breath ? '#8fc8ff' : '#ffffff';
      g.shadowColor = g.fillStyle; g.shadowBlur = onBeat || breath ? 14 : 4;
      g.beginPath(); g.arc(cx + Math.cos(a) * R2, cy + Math.sin(a) * R2, onBeat ? 7 : 5, 0, TAU); g.fill();
      g.shadowBlur = 0;
      g.font = 'bold 11px Segoe UI, sans-serif'; g.textAlign = 'left';
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.fillText(breath ? 'BREATH' : onBeat ? 'BEAT' : '', cx + R2 + 10, cy - R2 + 6);
      if (s.tempo.flash > 0) { g.globalAlpha = s.tempo.flash; g.strokeStyle = s.tempo.flashColor; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, R2 + 6 + (1 - s.tempo.flash) * 18, 0, TAU); g.stroke(); }
      g.restore();
    } else if (s.style === 'air') {
      g.save(); g.lineWidth = 5; g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(cx, cy, R2, 0, TAU); g.stroke();
      const off = s.time * 3;
      g.strokeStyle = '#bfeaff'; g.shadowColor = '#bfeaff'; g.shadowBlur = 10;
      for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(cx, cy, R2, off + k * TAU / 3, off + k * TAU / 3 + (TAU / 3) * s.pressure * 0.95); g.stroke(); }
      g.restore();
    } else if (s.style === 'water') {
      g.save();
      for (let i = 0; i < s.orbit.length; i++) {
        const a = s.time * 2.5 + i * TAU / Math.max(1, s.orbit.length);
        g.fillStyle = s.orbit[i] === 'fire' ? '#ff9a40' : '#5fc0ff'; g.shadowColor = g.fillStyle; g.shadowBlur = 12;
        g.beginPath(); g.arc(cx + Math.cos(a) * R2, cy + Math.sin(a) * R2, 7, 0, TAU); g.fill();
      }
      g.restore();
    }
    // --- root ring
    if (s.rootK > 0) {
      g.save(); g.lineWidth = 7; g.strokeStyle = 'rgba(199,154,98,0.9)'; g.shadowColor = '#c79a62'; g.shadowBlur = 10;
      g.beginPath(); g.arc(cx, cy, R + 4, Math.PI / 2 - Math.PI * s.rootK, Math.PI / 2 + Math.PI * s.rootK); g.stroke();
      g.shadowBlur = 0; g.fillStyle = '#e8c48e'; g.font = 'bold 13px Segoe UI, sans-serif'; g.textAlign = 'center';
      g.fillText(s.rootK >= 1 ? 'ROOTED — next strike spends all FLOW' : 'ROOTING…', cx, cy + R + 30);
      g.restore();
    }
    // --- spin arc (top) & drive chevrons
    if (Math.abs(s.spin) > 0.03) {
      const a0 = -Math.PI / 2, a1 = a0 + s.spin * (TAU / 3);
      g.save(); g.lineWidth = 4; g.strokeStyle = '#ffd75a'; g.shadowColor = '#ffd75a'; g.shadowBlur = 8; g.lineCap = 'round';
      g.beginPath(); g.arc(cx, cy, R - 7, Math.min(a0, a1), Math.max(a0, a1)); g.stroke();
      const ex = cx + Math.cos(a1) * (R - 7), ey = cy + Math.sin(a1) * (R - 7);
      const tx = -Math.sin(a1) * Math.sign(s.spin), ty = Math.cos(a1) * Math.sign(s.spin);
      g.fillStyle = '#ffd75a'; g.beginPath();
      g.moveTo(ex + tx * 9, ey + ty * 9); g.lineTo(ex - tx * 2 + Math.cos(a1) * 6, ey - ty * 2 + Math.sin(a1) * 6); g.lineTo(ex - tx * 2 - Math.cos(a1) * 6, ey - ty * 2 - Math.sin(a1) * 6); g.fill();
      g.restore();
    }
    if (s.drive > 0.12) {
      g.save(); g.strokeStyle = '#ffd75a'; g.lineWidth = 3; g.globalAlpha = 0.9;
      const n = Math.min(3, Math.ceil(s.drive * 3));
      for (let i = 0; i < n; i++) { const y = cy - R - 26 - i * 8; g.beginPath(); g.moveTo(cx - 8, y + 5); g.lineTo(cx, y - 2); g.lineTo(cx + 8, y + 5); g.stroke(); }
      g.restore();
    }

    // --- committed strokes (fading) with classifier labels
    for (const tr of s.trails) {
      const age = s.now - tr.t0;
      if (age > 0.9) continue;
      const a = 1 - age / 0.9;
      const ok = !!tr.g.type;
      this._stroke(tr.pts, cx, cy, R, ok ? col : '#888', a * 0.8, 6);
      const last = tr.pts[tr.pts.length - 1];
      if (last) {
        g.save(); g.globalAlpha = a; g.font = 'bold 15px Segoe UI, sans-serif'; g.textAlign = 'center';
        g.fillStyle = ok ? '#fff' : '#bbb'; g.shadowColor = '#000'; g.shadowBlur = 4;
        const lx = cx + last.x * R * 0.8, ly = cy - last.y * R * 0.8 - 16 - age * 20;
        g.fillText(tr.label || '?', lx, ly);
        g.restore();
      }
    }
    // --- live stroke
    if (s.drawing && s.pts.length > 1) this._stroke(s.pts, cx, cy, R, col, 1, 7);
    // --- hand cursor
    const hx = cx + s.hand.x * R, hy = cy - s.hand.y * R;
    g.save();
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy); g.lineTo(hx, hy); g.stroke();
    g.fillStyle = s.drawing ? col : '#ffffff'; g.shadowColor = col; g.shadowBlur = s.drawing ? 18 : 8;
    g.beginPath(); g.arc(hx, hy, s.drawing ? 9 : 7, 0, TAU); g.fill();
    g.restore();

    // --- big flow multiplier
    this.flowShown += (s.flowMult - this.flowShown) * 0.25;
    if (s.pulse) this.pulse = 1;
    this.pulse = Math.max(0, this.pulse - 0.04);
    const fm = this.flowShown, k = Math.min(1, (fm - 1) / 2);
    const fcol = `hsl(${40 - k * 70}, 100%, ${70 - k * 10}%)`;
    g.save();
    const fx = cx + R + 30, fy = cy - R * 0.45;
    g.translate(fx, fy); g.scale(1 + this.pulse * 0.35, 1 + this.pulse * 0.35);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.font = `800 ${Math.round(34 + k * 18)}px Segoe UI, sans-serif`;
    g.fillStyle = fcol; g.shadowColor = fcol; g.shadowBlur = 8 + k * 16;
    g.fillText('×' + fm.toFixed(1), 0, 0);
    g.shadowBlur = 0; g.font = 'bold 11px Segoe UI, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillText('FLOW', 2, 26 + k * 6);
    g.restore();

    // --- contextual prompt (e.g. water absorb)
    if (s.prompt) {
      g.save(); g.font = '800 20px Segoe UI, sans-serif'; g.textAlign = 'center';
      g.fillStyle = s.promptColor || '#fff'; g.shadowColor = '#000'; g.shadowBlur = 6;
      g.fillText(s.prompt, cx, cy - R - 52);
      g.restore();
    }
  }
}
