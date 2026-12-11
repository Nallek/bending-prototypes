// Strike entities: crescents that follow the drawn arc, projectiles, jets, lightning, ground waves,
// vortices, earth spikes. All share a Combat context (targets, enemy shots, juice helpers).
import * as THREE from 'three';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3(), _r = new THREE.Vector3();
const rnd = (a = 1) => (Math.random() * 2 - 1) * a;

export const PAL = {
  fire: { a: new THREE.Color(0xfff2b8), b: new THREE.Color(0xff9330), c: new THREE.Color(0xff3c10), css: '#ff8a3a' },
  air: { a: new THREE.Color(0xffffff), b: new THREE.Color(0xd8f2ff), c: new THREE.Color(0x8fd0ff), css: '#bfe8ff' },
  water: { a: new THREE.Color(0xe2f7ff), b: new THREE.Color(0x4ab2ff), c: new THREE.Color(0x1a62d8), css: '#4ab2ff' },
  earth: { a: new THREE.Color(0xe2cfa6), b: new THREE.Color(0x9e7c55), c: new THREE.Color(0x5e4732), css: '#c79a62' },
  steam: { a: new THREE.Color(0xffffff), b: new THREE.Color(0x8fd4ff), c: new THREE.Color(0xff7a30), css: '#9fdcff' },
  bolt: { a: new THREE.Color(0xffffff), b: new THREE.Color(0xc4e2ff), c: new THREE.Color(0x6f9cff), css: '#cfe6ff' },
};

function capsuleD2(p, base, y0, y1) {
  const cy = Math.max(base.y + y0, Math.min(p.y, base.y + y1));
  const dx = p.x - base.x, dy = p.y - cy, dz = p.z - base.z;
  return dx * dx + dy * dy + dz * dz;
}
/** squared distance from point p to segment a→a+d*len (d normalised) */
function segD2(p, a, d, len) {
  _r.subVectors(p, a);
  const t = Math.max(0, Math.min(len, _r.dot(d)));
  _r.addScaledVector(d, -t);
  return _r.lengthSq();
}

export class Combat {
  constructor(G, player) {
    this.G = G; this.player = player;
    this.targets = [];
    this.ents = [];
    this.enemyShots = [];
    this.onPlayerHit = null;   // (shot) => void
    this.onParry = null;       // (shot) => void
    this.onHit = null;         // (target, dmg) => void
    this.flash = new THREE.PointLight(0xffb070, 0, 30, 2);
    this.flash.position.set(0, -50, 0);
    G.scene.add(this.flash);
    this.flashI = 0;
    this.geo = {
      sphere: new THREE.SphereGeometry(1, 14, 10),
      cone: new THREE.ConeGeometry(0.45, 1, 6),
      box: new THREE.BoxGeometry(1, 1, 1),
      rock: new THREE.DodecahedronGeometry(1, 0),
    };
    const add = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    this.mat = {
      fire: add(0xffb050), water: add(0x5fbfff), air: add(0xe0f6ff), steam: add(0xb0e4ff), bolt: add(0xd8ecff),
      enemy: add(0xff6a20),
      rock: new THREE.MeshStandardMaterial({ color: 0x7d6a55, roughness: 0.95, flatShading: true }),
      waterBody: new THREE.MeshStandardMaterial({ color: 0x3d9be0, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 }),
    };
  }
  add(e) { this.ents.push(e); return e; }
  update(dt) {
    for (let i = this.ents.length - 1; i >= 0; i--) {
      const e = this.ents[i];
      if (!e.update(dt, this)) { if (e.dispose) e.dispose(this); this.ents.splice(i, 1); }
    }
    for (let i = this.enemyShots.length - 1; i >= 0; i--) if (!this.enemyShots[i].alive) this.enemyShots.splice(i, 1);
    if (this.flashI > 0) { this.flashI = Math.max(0, this.flashI - dt * 260); this.flash.intensity = this.flashI; }
  }
  doFlash(pos, color, intensity = 80) {
    this.flash.position.copy(pos); this.flash.color.set(color);
    this.flashI = Math.max(this.flashI, intensity); this.flash.intensity = this.flashI;
  }

  /** element particle recipe at a point. dir/spd = travel direction for streaking */
  emit(elem, pos, size = 0.6, alpha = 1, n = 1) {
    const fx = this.G.fx, dust = this.G.dust, P = PAL[elem] || PAL.fire;
    for (let k = 0; k < n; k++) {
      if (elem === 'fire') {
        fx.emit({ pos, vel: _w.set(rnd(0.8), 1.5 + Math.random() * 1.5, rnd(0.8)), color: P.b, size: size * (0.8 + Math.random() * 0.6), life: 0.32 + Math.random() * 0.2, drag: 2, gravity: 3, grow: 0.3, alpha });
        if (Math.random() < 0.6) fx.emit({ pos, vel: _w.set(rnd(0.4), 0.5, rnd(0.4)), color: P.a, size: size * 0.45, life: 0.16, drag: 2, grow: 0.5, alpha });
        if (Math.random() < 0.18) fx.emit({ pos, vel: _w.set(rnd(3), 2 + Math.random() * 3, rnd(3)), color: P.c, size: 0.12, life: 0.6, drag: 1, gravity: -4, alpha });
      } else if (elem === 'air') {
        dust.emit({ pos, vel: _w.set(rnd(1), rnd(0.6), rnd(1)), color: P.a, size: size * 1.3, life: 0.35 + Math.random() * 0.2, drag: 3, grow: 1.8, alpha: 0.22 * alpha });
        if (Math.random() < 0.5) fx.emit({ pos, vel: _w.set(rnd(0.6), rnd(0.6), rnd(0.6)), color: P.c, size: size * 0.5, life: 0.25, drag: 2, grow: 1.5, alpha: 0.35 * alpha });
      } else if (elem === 'water') {
        fx.emit({ pos, vel: _w.set(rnd(0.6), rnd(0.6), rnd(0.6)), color: P.b, size: size * (0.7 + Math.random() * 0.4), life: 0.3, drag: 3, grow: 0.6, alpha: 0.8 * alpha });
        if (Math.random() < 0.7) dust.emit({ pos, vel: _w.set(rnd(2), 1 + Math.random() * 2, rnd(2)), color: P.c, size: 0.16, life: 0.6, drag: 0.5, gravity: -14, alpha: 0.9 * alpha });
        if (Math.random() < 0.3) fx.emit({ pos, vel: _w.set(0, 0, 0), color: P.a, size: size * 0.4, life: 0.15, alpha });
      } else if (elem === 'earth') {
        dust.emit({ pos, vel: _w.set(rnd(1.2), 0.5 + Math.random(), rnd(1.2)), color: P.b, size: size * 1.2, life: 0.55 + Math.random() * 0.3, drag: 2, gravity: -1, grow: 1.6, alpha: 0.55 * alpha });
        if (Math.random() < 0.5) dust.emit({ pos, vel: _w.set(rnd(3), 2 + Math.random() * 3, rnd(3)), color: P.c, size: 0.18, life: 0.7, drag: 0.3, gravity: -18, alpha });
      } else if (elem === 'steam') {
        fx.emit({ pos, vel: _w.set(rnd(0.6), 0.6, rnd(0.6)), color: Math.random() < 0.5 ? P.b : P.c, size: size * (0.8 + Math.random() * 0.5), life: 0.3, drag: 2, grow: 0.6, alpha });
        dust.emit({ pos, vel: _w.set(rnd(0.6), 1.2, rnd(0.6)), color: P.a, size: size * 1.2, life: 0.5, drag: 2, grow: 2, alpha: 0.18 });
      } else { // bolt
        fx.emit({ pos, vel: _w.set(0, 0, 0), color: Math.random() < 0.5 ? P.a : P.b, size, life: 0.12 + Math.random() * 0.12, alpha });
      }
    }
  }
  burst(elem, pos, n, spread, size) {
    const P = PAL[elem] || PAL.fire;
    const tgt = elem === 'earth' || elem === 'air' ? this.G.dust : this.G.fx;
    const col = elem === 'air' ? P.a : P.b;
    tgt.burst(pos, n, { spread, size, life: 0.55, drag: 2.5, color: col, grow: elem === 'air' || elem === 'earth' ? 2 : 0.4, gravity: elem === 'earth' ? -8 : 1, alpha: elem === 'air' ? 0.3 : elem === 'earth' ? 0.6 : 1 });
    if (elem !== 'air' && elem !== 'earth') this.G.fx.burst(pos, Math.ceil(n / 3), { spread: spread * 0.5, size: size * 0.6, life: 0.25, color: P.a, drag: 3 });
  }

  forTargets(p, r, set, fn) {
    let n = 0;
    for (const t of this.targets) {
      if (!t.alive() || (set && set.has(t))) continue;
      const rr = r + t.r;
      if (capsuleD2(p, t.base(), t.y0, t.y1) > rr * rr) continue;
      if (set) set.add(t);
      fn(t); n++;
    }
    return n;
  }
  /** apply a hit to a target (+ juice) */
  hit(t, dir, knock, dmg, point, up = 0) {
    t.hit(dir, knock, dmg, point, up);
    this.G.hitStop = Math.max(this.G.hitStop, Math.min(0.13, 0.025 + dmg * 0.0014));
    this.G.sfx.play('hit', { vol: Math.min(1, 0.35 + dmg / 50), pitch: 0.8 + Math.random() * 0.3 });
    if (this.onHit) this.onHit(t, dmg);
  }
  radial(center, radius, knock, dmg, up = 0, set = null) {
    for (const t of this.targets) {
      if (!t.alive() || (set && set.has(t))) continue;
      const b = t.base();
      _q.set(b.x - center.x, 0, b.z - center.z);
      const d = _q.length();
      if (d > radius + t.r) continue;
      const k = 1 - Math.min(1, d / (radius + t.r)) * 0.6;
      if (d > 1e-3) _q.multiplyScalar(1 / d); else _q.set(0, 0, 1);
      if (set) set.add(t);
      t.center(_p);
      this.hit(t, _q.clone(), knock * k, dmg * k, _p.clone(), up * k);
    }
  }
  cancelEnemyShots(p, r) {
    let n = 0;
    for (const s of this.enemyShots) {
      if (!s.alive) continue;
      const rr = r + s.r;
      if (s.pos.distanceToSquared(p) < rr * rr) { s.parry(this); n++; }
    }
    return n;
  }
  cancelEnemyShotsSeg(a, d, len, r) {
    for (const s of this.enemyShots) if (s.alive && segD2(s.pos, a, d, len) < (r + s.r) ** 2) s.parry(this);
  }
  /** player capsule test */
  playerD2(p) { return capsuleD2(p, this.player.feet, 0.2, 1.7); }
}

/* -------- Crescent: element sweeps exactly the drawn arc, then the whole shape flies forward -------- */
export class Crescent {
  /** o: elem, path [{x,y}] (hand space), origin, fwd, right, S (m per hand unit), sweep (s), speed, range,
   *     hitR, dmg, knock, lateral (-1..1), up (launch), grow, rise (m up per m travelled), size, density */
  constructor(C, o) {
    this.o = o; this.t = 0; this.dist = 0;
    this.n = o.path.length;
    this.lx = new Float32Array(this.n); this.ly = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.lx[i] = o.path[i].x; this.ly[i] = o.path[i].y; }
    this.origin = o.origin.clone(); this.fwd = o.fwd.clone(); this.right = o.right.clone();
    this.hitSet = new Set();
    this.dir = this.fwd.clone().addScaledVector(this.right, o.lateral || 0).normalize();
  }
  nodePos(i, out) {
    const o = this.o, s = 1 + (o.grow ?? 0.5) * (this.dist / o.range);
    out.copy(this.origin).addScaledVector(this.fwd, this.dist).addScaledVector(this.right, this.lx[i] * o.S * s);
    out.y += this.ly[i] * o.S + this.dist * (o.rise || 0);
    if (out.y < 0.2) out.y = 0.2;
    return out;
  }
  update(dt, C) {
    const o = this.o;
    this.t += dt;
    const rev = Math.min(1, this.t / o.sweep);
    const count = Math.max(1, Math.ceil(rev * this.n));
    if (rev >= 1) this.dist += o.speed * dt;
    const fade = Math.max(0, 1 - this.dist / o.range);
    const dens = o.density ?? 1;
    for (let i = 0; i < count; i++) {
      this.nodePos(i, _p);
      const newest = i >= count - 2 && rev < 1;
      C.emit(o.elem, _p, o.size * (0.55 + 0.45 * fade) * (newest ? 1.4 : 1), 0.4 + 0.6 * fade, dens >= 1 || Math.random() < dens ? 1 : 0);
      C.forTargets(_p, o.hitR, this.hitSet, (t) => C.hit(t, this.dir, o.knock, o.dmg, _p.clone(), o.up || 0));
      C.cancelEnemyShots(_p, o.hitR * 0.8);
    }
    return this.dist < o.range;
  }
}

/* -------- Shot: projectile (player or enemy) -------- */
export class Shot {
  /** o: team, elem, pos, vel, r, dmg, knock, up, life, gravity, splash, emerge, mesh: 'core'|'rock'|'column'|'none', size, big */
  constructor(C, o) {
    this.o = o; this.team = o.team; this.elem = o.elem;
    this.pos = o.pos.clone(); this.vel = o.vel.clone();
    this.r = o.r ?? 0.35; this.dmg = o.dmg ?? 10; this.knock = o.knock ?? 6;
    this.life = o.life ?? 3; this.alive = true; this.emerge = o.emerge || 0; this.emerge0 = this.emerge;
    this.age = 0;
    const kind = o.mesh ?? 'core';
    if (kind === 'core') {
      this.mesh = new THREE.Mesh(C.geo.sphere, this.team === 'enemy' ? C.mat.enemy : (C.mat[this.elem] || C.mat.fire));
      this.mesh.scale.setScalar(this.r * 0.8);
    } else if (kind === 'rock') {
      this.mesh = new THREE.Mesh(C.geo.rock, C.mat.rock); this.mesh.scale.setScalar(this.r); this.mesh.castShadow = true;
    } else if (kind === 'column') {
      this.mesh = new THREE.Mesh(C.geo.box, C.mat.rock);
      this.mesh.scale.set(this.r * 1.6, this.r * 1.6, this.r * 4.2); this.mesh.castShadow = true;
      _v.copy(this.vel).normalize();
      this.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _v);
    }
    if (this.mesh) { this.mesh.position.copy(this.pos); C.G.scene.add(this.mesh); }
    this.spin = new THREE.Vector3(rnd(6), rnd(6), rnd(6));
    if (this.team === 'enemy') C.enemyShots.push(this);
  }
  update(dt, C) {
    if (!this.alive) return false;
    this.age += dt;
    if (this.emerge > 0) {        // rock column rising out of the ground before launch
      this.emerge -= dt;
      const k = 1 - this.emerge / this.emerge0;
      this.mesh.position.copy(this.pos); this.mesh.position.y = this.pos.y - (1 - k) * 2.2;
      if (Math.random() < 0.8) C.emit('earth', _p.copy(this.pos).setY(0.2), 0.7, 1, 1);
      return true;
    }
    this.life -= dt;
    if (this.life <= 0) { this.explode(C, false); return false; }
    this.vel.y += (this.o.gravity || 0) * dt;
    this.pos.addScaledVector(this.vel, dt);
    // trail
    const sz = this.o.size ?? this.r * 2.2;
    C.emit(this.elem, this.pos, sz, 1, this.o.big ? 3 : 2);
    if (this.mesh) {
      this.mesh.position.copy(this.pos);
      if (this.o.mesh === 'rock') { this.mesh.rotation.x += this.spin.x * dt; this.mesh.rotation.y += this.spin.y * dt; }
      else if (this.o.mesh !== 'column') this.mesh.scale.setScalar(this.r * (0.75 + Math.sin(this.age * 40) * 0.08));
    }
    // world collisions
    if (this.pos.y < this.r * 0.4) { this.explode(C, true); return false; }
    if (Math.hypot(this.pos.x, this.pos.z) > C.G.world.arenaRadius - 0.3) { this.explode(C, true); return false; }
    for (const b of C.G.engine.boxes) {
      const p = this.pos;
      if (p.x > b.min.x - this.r && p.x < b.max.x + this.r && p.y > b.min.y - this.r && p.y < b.max.y + this.r && p.z > b.min.z - this.r && p.z < b.max.z + this.r) { this.explode(C, true); return false; }
    }
    if (this.team === 'player') {
      let hitT = null;
      C.forTargets(this.pos, this.r, null, (t) => { if (!hitT) hitT = t; });
      if (hitT) {
        _v.copy(this.vel).normalize();
        C.hit(hitT, _v.clone(), this.knock, this.dmg, this.pos.clone(), this.o.up || 0);
        this.explode(C, true); return false;
      }
      // clash with enemy shots: both die unless this one is heavy
      for (const s of C.enemyShots) {
        if (!s.alive) continue;
        if (s.pos.distanceToSquared(this.pos) < (s.r + this.r) ** 2) {
          s.parry(C);
          if (this.dmg < 22) { this.explode(C, true); return false; }
        }
      }
    } else if (this.team === 'enemy') {
      const rr = this.r + 0.45;
      if (C.playerD2(this.pos) < rr * rr) { if (C.onPlayerHit) C.onPlayerHit(this); this.explode(C, true); return false; }
    }
    return true;
  }
  parry(C) {
    if (!this.alive) return;
    C.burst(this.elem, this.pos, 18, 4, 0.5);
    C.G.sfx.play('crack', { vol: 0.5, pitch: 1.4 });
    if (C.onParry) C.onParry(this);
    this.kill(C);
  }
  kill(C) { this.alive = false; if (this.mesh) { C.G.scene.remove(this.mesh); this.mesh = null; } }
  explode(C, hard) {
    if (!this.alive) return;
    const n = Math.min(60, 12 + Math.round(this.dmg * 0.8));
    C.burst(this.elem, this.pos, n, 3 + this.r * 6, 0.4 + this.r * 0.8);
    if (hard) {
      C.G.rings.spawn(_p.copy(this.pos).setY(Math.max(0.05, this.pos.y)), { color: PAL[this.elem]?.css || '#fff', maxRadius: 1 + this.r * 5, life: 0.3, opacity: 0.6, normal: this.pos.y < 0.6 ? undefined : _v.copy(this.vel).normalize().negate() });
      if (this.elem === 'fire' || this.elem === 'steam') C.doFlash(this.pos, 0xffa060, 20 + this.dmg);
      C.G.sfx.play(this.elem === 'water' || this.elem === 'steam' ? 'splash' : this.elem === 'earth' ? 'thud' : this.elem === 'air' ? 'whoosh' : 'fire', { vol: 0.5, pitch: 1.1 });
    }
    if (this.o.splash && this.team === 'player') C.radial(this.pos, this.o.splash, this.knock * 0.5, this.dmg * 0.35, 1.5);
    this.kill(C);
  }
  dispose(C) { this.kill(C); }
}

/* -------- Jet: focused continuous stream from the hand -------- */
export class Jet {
  /** o: elem, getOrigin(out), getDir(out), dur, len, dps, knock, width, onEnd */
  constructor(C, o) { this.o = o; this.t = 0; this.tick = 0; this.a = new THREE.Vector3(); this.d = new THREE.Vector3(); }
  update(dt, C) {
    const o = this.o;
    this.t += dt;
    o.getOrigin(this.a); o.getDir(this.d);
    const grow = Math.min(1, this.t / 0.12), fadeOut = this.t > o.dur - 0.15 ? (o.dur - this.t) / 0.15 : 1;
    const L = o.len * grow;
    const fx = C.G.fx, P = PAL[o.elem];
    const spd = 42;
    for (let k = 0; k < 9; k++) {
      _p.copy(this.a).addScaledVector(this.d, Math.random() * 0.6);
      _v.copy(this.d).multiplyScalar(spd * (0.85 + Math.random() * 0.3)).add(_w.set(rnd(1.5), rnd(1.5), rnd(1.5)));
      fx.emit({ pos: _p, vel: _v, color: Math.random() < 0.35 ? P.a : P.b, size: 0.5 + Math.random() * 0.5, life: L / spd, drag: 0.2, grow: 2.6, alpha: fadeOut });
    }
    fx.emit({ pos: this.a, vel: _v.set(0, 0, 0), color: P.a, size: 1.1, life: 0.06, alpha: fadeOut });
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.07;
      for (const t of C.targets) {
        if (!t.alive()) continue;
        t.center(_q);
        const rr = o.width + t.r + 0.4;
        if (segD2(_q, this.a, this.d, L) < rr * rr) C.hit(t, this.d.clone(), o.knock * 0.35, o.dps * 0.07, _q.clone(), 0.3);
      }
      C.cancelEnemyShotsSeg(this.a, this.d, L, o.width);
      C.doFlash(_p.copy(this.a).addScaledVector(this.d, 2), 0xffa050, 40);
    }
    if (this.t >= o.dur && o.onEnd) o.onEnd();
    return this.t < o.dur;
  }
}

/* -------- Lightning bolt: instant hitscan, jagged line + branches + glow particles -------- */
export class Bolt {
  constructor(C, from, to, o = {}) {
    this.from = from.clone(); this.to = to.clone(); this.t = 0; this.life = o.life ?? 0.38; this.re = 0;
    this.N = 18; this.B = 4; this.BN = 6;
    const segs = this.N + this.B * this.BN;
    this.arr = new Float32Array(segs * 2 * 3);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.arr, 3));
    this.mat = new THREE.LineBasicMaterial({ color: 0xe8f2ff, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    this.line = new THREE.LineSegments(this.geo, this.mat);
    this.line.frustumCulled = false;
    C.G.scene.add(this.line);
    this.pts = [];
    this._gen(C);
  }
  _gen(C) {
    const a = this.from, b = this.to;
    const d = _v.subVectors(b, a); const len = d.length(); d.normalize();
    const side = _w.set(-d.z, 0, d.x).normalize(); const up = _q.crossVectors(side, d).normalize();
    this.pts.length = 0;
    for (let i = 0; i <= this.N; i++) {
      const k = i / this.N, amp = Math.sin(k * Math.PI) * Math.min(1.4, len * 0.07);
      const p = a.clone().addScaledVector(d, len * k);
      if (i > 0 && i < this.N) p.addScaledVector(side, rnd(amp)).addScaledVector(up, rnd(amp));
      this.pts.push(p);
    }
    let w = 0;
    const put = (p) => { this.arr[w++] = p.x; this.arr[w++] = p.y; this.arr[w++] = p.z; };
    for (let i = 0; i < this.N; i++) { put(this.pts[i]); put(this.pts[i + 1]); }
    for (let bi = 0; bi < this.B; bi++) {
      let p = this.pts[2 + Math.floor(Math.random() * (this.N - 4))].clone();
      const bd = new THREE.Vector3().copy(d).addScaledVector(side, rnd(1.2)).addScaledVector(up, rnd(1.0)).normalize();
      for (let j = 0; j < this.BN; j++) {
        const q = p.clone().addScaledVector(bd, 0.4 + Math.random() * 0.7).add(new THREE.Vector3(rnd(0.3), rnd(0.3), rnd(0.3)));
        put(p); put(q); p = q;
      }
    }
    this.geo.attributes.position.needsUpdate = true;
    // glow particles along the main channel
    for (let i = 0; i < this.N; i++) {
      for (let s = 0; s < 3; s++) {
        _p.lerpVectors(this.pts[i], this.pts[i + 1], s / 3);
        C.emit('bolt', _p, 0.55 + Math.random() * 0.4, 1, 1);
      }
    }
  }
  update(dt, C) {
    this.t += dt; this.re -= dt;
    if (this.re <= 0 && this.t < this.life * 0.7) { this.re = 0.05; this._gen(C); }
    this.mat.opacity = Math.max(0, 1 - this.t / this.life) * (0.6 + Math.random() * 0.4);
    return this.t < this.life;
  }
  dispose(C) { C.G.scene.remove(this.line); this.geo.dispose(); this.mat.dispose(); }
}

/* -------- GroundWave: a line of element racing along the floor -------- */
export class GroundWave {
  /** o: elem, origin, dir (flat), speed, range, width, dmg, knock, up, spikes */
  constructor(C, o) {
    this.o = o; this.d = 0.6; this.prev = 0; this.hitSet = new Set(); this.spikeAcc = 0;
    this.origin = o.origin.clone().setY(0); this.dir = o.dir.clone().setY(0).normalize();
    this.perp = new THREE.Vector3(-this.dir.z, 0, this.dir.x);
  }
  update(dt, C) {
    const o = this.o;
    this.prev = this.d; this.d += o.speed * dt;
    const fade = 1 - this.d / o.range;
    for (let k = -2; k <= 2; k++) {
      _p.copy(this.origin).addScaledVector(this.dir, this.d + rnd(0.3)).addScaledVector(this.perp, (k / 2) * o.width * 0.5 + rnd(0.15));
      _p.y = 0.25 + Math.random() * 0.4;
      C.emit(o.elem, _p, 0.75 * (0.6 + 0.4 * fade) * (o.size || 1), 1, 1);
    }
    if (o.elem === 'fire' && Math.random() < 0.5) C.G.fx.emit({ pos: _p.copy(this.origin).addScaledVector(this.dir, this.d).setY(0.6), vel: _v.set(0, 7, 0), color: PAL.fire.b, size: 1.1, life: 0.35, drag: 3, grow: 0.3 });
    if (o.spikes) {
      this.spikeAcc += o.speed * dt;
      while (this.spikeAcc > 0.8) {
        this.spikeAcc -= 0.8;
        C.add(new Spike(C, _p.copy(this.origin).addScaledVector(this.dir, this.d).addScaledVector(this.perp, rnd(0.4)), 0.8 + Math.random() * 0.8 * (o.size || 1), 0));
      }
    }
    for (const t of C.targets) {
      if (!t.alive() || this.hitSet.has(t)) continue;
      const b = t.base();
      _q.set(b.x - this.origin.x, 0, b.z - this.origin.z);
      const along = _q.dot(this.dir), lat = Math.abs(_q.dot(this.perp));
      if (along > this.prev - 0.8 && along < this.d + 0.8 && lat < o.width * 0.5 + t.r && b.y < 1.5) {
        this.hitSet.add(t); t.center(_p);
        C.hit(t, this.dir.clone(), o.knock, o.dmg, _p.clone(), o.up);
      }
    }
    // stop at walls
    _p.copy(this.origin).addScaledVector(this.dir, this.d);
    for (const b of C.G.engine.boxes) if (_p.x > b.min.x && _p.x < b.max.x && _p.z > b.min.z && _p.z < b.max.z) { C.burst(o.elem, _p.setY(0.5), 20, 4, 0.7); return false; }
    return this.d < o.range;
  }
}

/* -------- Spike: earth cone that bursts up then sinks (optionally launches what it hits) -------- */
export class Spike {
  constructor(C, pos, h, launch = 0, o = {}) {
    this.mesh = new THREE.Mesh(C.geo.cone, C.mat.rock);
    this.h = h; this.t = 0; this.life = o.life ?? 0.9;
    this.mesh.scale.set(h * 0.7 * (o.thick || 1), h, h * 0.7 * (o.thick || 1));
    this.mesh.position.copy(pos).setY(-h);
    this.mesh.rotation.set(rnd(0.25), Math.random() * 6, rnd(0.25));
    this.mesh.castShadow = true;
    this.pos = pos.clone().setY(0);
    C.G.scene.add(this.mesh);
    C.emit('earth', _p.copy(pos).setY(0.3), 0.8, 1, 3);
    if (launch > 0) {
      const set = new Set();
      C.forTargets(_p.copy(pos).setY(0.6), 0.9 * (o.thick || 1), set, (t) => C.hit(t, _v.set(0, 1, 0).clone(), 1, o.dmg ?? 10, _p.clone(), launch));
    }
  }
  update(dt) {
    this.t += dt;
    const k = this.t < 0.08 ? this.t / 0.08 : this.t < this.life - 0.3 ? 1 : Math.max(0, (this.life - this.t) / 0.3);
    this.mesh.position.y = -this.h * 0.5 + (k * this.h) * 0.75 - this.h * 0.25;
    return this.t < this.life;
  }
  dispose(C) { C.G.scene.remove(this.mesh); }
}

/* -------- Vortex: pulls targets (and enemy shots) into a spinning column, then pops -------- */
export class Vortex {
  /** o: elem, center, radius, life, pull, dmg, spin(±1) */
  constructor(C, o) { this.o = o; this.t = 0; this.tick = 0; this.c = o.center.clone().setY(0); }
  update(dt, C) {
    const o = this.o; this.t += dt;
    const k = Math.min(1, this.t / 0.25) * (this.t > o.life - 0.3 ? Math.max(0, (o.life - this.t) / 0.3) : 1);
    const R = o.radius * 1.35;
    // particles: spiral column
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, rr = (0.25 + Math.random() * 0.75) * o.radius * (0.4 + 0.6 * k), h = Math.random() * 3.8;
      _p.set(this.c.x + Math.cos(a) * rr * (0.4 + h / 6), h + 0.1, this.c.z + Math.sin(a) * rr * (0.4 + h / 6));
      const s = (o.spin || 1) * (6 + 10 * k);
      _v.set(-Math.sin(a) * s, 1.5, Math.cos(a) * s).addScaledVector(_w.set(-Math.cos(a), 0, -Math.sin(a)), 2.5);
      C.G.dust.emit({ pos: _p, vel: _v, color: PAL.air.a, size: 0.9 + Math.random() * 0.7, life: 0.45, drag: 1, grow: 1.6, alpha: 0.22 * k });
      if (i % 3 === 0) C.G.fx.emit({ pos: _p, vel: _v, color: PAL.air.c, size: 0.35, life: 0.3, drag: 1, alpha: 0.5 * k });
    }
    for (const t of C.targets) {
      if (!t.alive()) continue;
      const b = t.base();
      _q.set(this.c.x - b.x, 0, this.c.z - b.z);
      const d = _q.length();
      if (d > R) continue;
      const f = (1 - d / R) * o.pull * k * dt;
      if (d > 0.3) _q.multiplyScalar(1 / d);
      _v.set(-_q.z, 0, _q.x).multiplyScalar(f * 0.8 * (o.spin || 1));
      _v.addScaledVector(_q, d > 0.6 ? f : -f * 0.5);
      _v.y = (t.kind === 'dummy' ? 26 : 18) * k * dt * (1 - d / R);
      t.push(_v);
    }
    for (const s of C.enemyShots) {
      if (!s.alive) continue;
      _q.set(this.c.x - s.pos.x, 0, this.c.z - s.pos.z);
      const d = _q.length();
      if (d < R) { s.vel.multiplyScalar(1 - 2.5 * dt); s.vel.addScaledVector(_q.normalize(), 25 * dt); s.vel.addScaledVector(_v.set(-_q.z, 0, _q.x), 30 * dt); s.life = Math.min(s.life, 1.2); }
    }
    this.tick -= dt;
    if (this.tick <= 0) {
      this.tick = 0.3;
      for (const t of C.targets) { if (!t.alive()) continue; const b = t.base(); if (Math.hypot(b.x - this.c.x, b.z - this.c.z) < o.radius) { t.center(_p); t.hit(_v.set(0, 0.0001, 0), 0, o.dmg, _p, 0); } }
    }
    if (this.t >= o.life) {
      C.radial(_p.copy(this.c).setY(1), o.radius, 9 + o.pull * 0.3, o.dmg * 3, 4);
      C.G.rings.spawn(_p.copy(this.c).setY(0.1), { color: '#e8f8ff', maxRadius: o.radius * 1.6, life: 0.45, opacity: 0.7 });
      C.G.dust.burst(_p.copy(this.c).setY(1.2), 40, { spread: 9, size: 1.1, life: 0.6, color: PAL.air.a, alpha: 0.3, drag: 3, grow: 2 });
      C.G.sfx.play('whoosh', { vol: 0.9, pitch: 0.6 });
      return false;
    }
    return true;
  }
}
