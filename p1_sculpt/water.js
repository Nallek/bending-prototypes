// Water: pools, cohesive drop blobs that trail a chain behind the hand target (so fast motion whips), loose puddles.
import * as THREE from 'three';
import { Body } from '../core/physics.js';

export const WATER_GROUP = 7;
const CH = 8;                 // chain points behind the hand
const DROP_R = 0.2, DROP_M = 0.45;
const _a = new THREE.Vector3(), _t = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();

export class WaterSystem {
  constructor(G, pools) {
    this.G = G;
    this.max = 260;
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshStandardMaterial({ color: 0x3d9be8, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.78, emissive: 0x0b3260, emissiveIntensity: 0.6 });
    this.mesh = new THREE.InstancedMesh(geo, mat, this.max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    G.scene.add(this.mesh);
    this.drops = [];
    this.chain = []; this.chainVel = [];
    for (let i = 0; i < CH; i++) { this.chain.push(new THREE.Vector3()); this.chainVel.push(new THREE.Vector3()); }
    this._prev = []; for (let i = 0; i < CH; i++) this._prev.push(new THREE.Vector3());
    // pools
    this.pools = [];
    const poolMat = new THREE.MeshStandardMaterial({ color: 0x2f7fd0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.72, emissive: 0x08305a, emissiveIntensity: 0.5 });
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x6d6252, roughness: 0.9 });
    for (const p of pools) {
      const m = new THREE.Mesh(new THREE.CircleGeometry(p.radius, 48), poolMat);
      m.rotation.x = -Math.PI / 2; m.position.set(p.pos.x, 0.03, p.pos.z); m.receiveShadow = true;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(p.radius + 0.05, 0.16, 6, 48), rimMat);
      rim.rotation.x = Math.PI / 2; rim.position.set(p.pos.x, 0.05, p.pos.z); rim.castShadow = true; rim.receiveShadow = true;
      G.scene.add(m, rim);
      this.pools.push({ pos: p.pos.clone(), radius: p.radius, mesh: m, t: Math.random() * 3 });
    }
    G.world.onRemove(b => { if (b.userData.kind === 'water') { const i = this.drops.indexOf(b); if (i >= 0) this.drops.splice(i, 1); } });
  }

  poolAt(p) {
    for (const pl of this.pools) { const dx = p.x - pl.pos.x, dz = p.z - pl.pos.z; if (dx * dx + dz * dz < (pl.radius + 0.3) ** 2 && p.y < 0.3) return pl; }
    return null;
  }

  _makeDrop(pos, vel) {
    if (this.drops.length >= this.max) { // recycle oldest loose drop
      const old = this.drops.find(d => !d.userData.held); if (old) { old.alive = false; this.drops.splice(this.drops.indexOf(old), 1); } else return null;
    }
    const b = this.G.world.add(new Body({
      pos, vel, radius: DROP_R, mass: DROP_M, restitution: 0.05, friction: 3, drag: 0.15, group: WATER_GROUP,
      userData: { kind: 'water', held: true, loose: false, owner: 'player', slot: 0, off: new THREE.Vector3(), scale: 1 },
    }));
    b.gravityScale = 0;
    this.drops.push(b);
    return b;
  }

  _assign(list, head) {
    // more drops in the head, thinner tail
    const n = list.length;
    for (let i = 0; i < n; i++) {
      const f = i / n;
      const slot = Math.min(CH - 1, Math.floor(Math.pow(f, 1.35) * CH));
      const u = list[i].userData;
      u.slot = slot; u.held = true; u.loose = false;
      const taper = 0.42 * (1 - slot / CH) + 0.1;
      u.off.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(taper * Math.cbrt(Math.random()));
      list[i].gravityScale = 0; list[i].life = Infinity;
    }
    for (let i = 0; i < CH; i++) { this.chain[i].copy(head); this._prev[i].copy(head); this.chainVel[i].set(0, 0, 0); }
  }

  /** Draw a fresh blob out of a pool at point p. */
  draw(p, n, head) {
    const list = [];
    for (let i = 0; i < n; i++) {
      const pos = new THREE.Vector3(p.x + (Math.random() - 0.5) * 1.4, 0.25 + Math.random() * 0.3, p.z + (Math.random() - 0.5) * 1.4);
      const vel = new THREE.Vector3((Math.random() - 0.5) * 2, 4 + Math.random() * 5, (Math.random() - 0.5) * 2);
      const b = this._makeDrop(pos, vel); if (b) list.push(b);
    }
    this._assign(list, p.clone().setY(0.6));
    this.G.dust.burst(p.clone().setY(0.3), 26, { color: 0x9fd4ff, size: 0.35, life: 0.6, spread: 4, upBias: 2, gravity: -14, alpha: 0.7 });
    this.G.fx.burst(p.clone().setY(0.3), 10, { color: 0x3a8ad0, size: 0.4, life: 0.4, spread: 2 });
    return list;
  }

  /** Re-gather loose drops near point p. */
  gather(p, radius, maxN = 40) {
    const list = [];
    for (const d of this.drops) {
      if (d.userData.held || !d.alive) continue;
      if (d.pos.distanceToSquared(p) < radius * radius) list.push(d);
      if (list.length >= maxN) break;
    }
    if (list.length < 3) return null;
    const c = new THREE.Vector3(); for (const d of list) c.add(d.pos); c.multiplyScalar(1 / list.length);
    this._assign(list, c);
    for (const d of list) d.vel.y += 5;
    return list;
  }

  looseNear(p, radius) {
    let n = 0; for (const d of this.drops) if (!d.userData.held && d.alive && d.pos.distanceToSquared(p) < radius * radius) n++;
    return n;
  }

  /** drive held drops: chain trails hand target; drops spring to chain slots (tail = low damping -> whip). */
  updateHeld(list, hand, handVel, dt, realDt, grip) {
    const ch = this.chain;
    ch[0].copy(hand);
    const relax = 1 - Math.exp(-7 * dt);
    const Lmax = 0.42;
    for (let i = 1; i < CH; i++) {
      ch[i].lerp(ch[i - 1], relax);
      _t.subVectors(ch[i], ch[i - 1]);
      const l = _t.length();
      if (l > Lmax) ch[i].copy(ch[i - 1]).addScaledVector(_t, Lmax / l);
    }
    const rd = Math.max(1e-3, realDt);
    for (let i = 0; i < CH; i++) {
      _t.subVectors(ch[i], this._prev[i]).multiplyScalar(1 / rd);
      if (i === 0) _t.copy(handVel);
      this.chainVel[i].lerp(_t, 0.5);
      this._prev[i].copy(ch[i]);
    }
    const aMax = 700 * (0.4 + 0.8 * grip);
    for (const d of list) {
      if (!d.alive) continue;
      const u = d.userData, s = u.slot / (CH - 1);
      const k = (330 - 190 * s) * (0.45 + 0.55 * grip);
      const c = 2 * Math.sqrt(k) * (0.85 - 0.6 * s);
      _a.copy(ch[u.slot]).add(u.off).sub(d.pos).multiplyScalar(k);
      _t.subVectors(this.chainVel[u.slot], d.vel).multiplyScalar(c);
      _a.add(_t);
      const al = _a.length(); if (al > aMax) _a.multiplyScalar(aMax / al);
      d.vel.addScaledVector(_a, dt);
      const sp = d.vel.length(); if (sp > 70) d.vel.multiplyScalar(70 / sp);
    }
  }

  release(list) {
    for (const d of list) {
      if (!d.alive) continue;
      d.userData.held = false; d.gravityScale = 1; d.life = d.age + 9;
    }
  }

  stats(list, outC, outV) {
    outC.set(0, 0, 0); outV.set(0, 0, 0); let n = 0;
    for (const d of list) { if (!d.alive) continue; outC.add(d.pos); outV.add(d.vel); n++; }
    if (n) { outC.multiplyScalar(1 / n); outV.multiplyScalar(1 / n); }
    return n;
  }

  update(dt, time) {
    // pool shimmer
    for (const pl of this.pools) {
      pl.t -= dt;
      if (pl.t < 0) { pl.t = 1.2 + Math.random() * 1.5; this.G.rings.spawn(new THREE.Vector3(pl.pos.x + (Math.random() - 0.5) * pl.radius, 0.06, pl.pos.z + (Math.random() - 0.5) * pl.radius), { color: 0xbfe6ff, maxRadius: 0.9, life: 1.2, opacity: 0.35 }); }
    }
    // sync instances
    let n = 0;
    for (const d of this.drops) {
      if (!d.alive) continue;
      const u = d.userData;
      let s = u.held ? 0.33 : 0.26;
      const remain = d.life - d.age;
      if (remain < 2) s *= Math.max(0.05, remain / 2);
      // stretch along velocity
      const sp = d.vel.length();
      const st = Math.min(1.9, 1 + sp * 0.02);
      if (sp > 1) { _t.copy(d.vel).multiplyScalar(1 / sp); _q.setFromUnitVectors(_a.set(0, 1, 0), _t); } else _q.identity();
      _s.set(s / Math.sqrt(st), s * st, s / Math.sqrt(st));
      if (!u.held && d.grounded && sp < 1.5) _s.set(s * 1.4, s * 0.45, s * 1.4);
      _m.compose(d.pos, _q, _s);
      this.mesh.setMatrixAt(n++, _m);
      if (n >= this.max) break;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
