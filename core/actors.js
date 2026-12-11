// Player character + training dummies + floating world text.
import * as THREE from 'three';
import { Body } from './physics.js';

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);

/* ---------------- Floating text (DOM, projected) ---------------- */
let floatLayer = null;
const floaters = [];
export function floatText(worldPos, text, { color = '#fff', size = 18, life = 0.9, rise = 1.6 } = {}) {
  if (!floatLayer) {
    floatLayer = document.createElement('div');
    floatLayer.id = 'float-layer';
    document.body.appendChild(floatLayer);
  }
  const el = document.createElement('div');
  el.className = 'floater';
  el.textContent = text;
  el.style.color = color;
  el.style.fontSize = size + 'px';
  floatLayer.appendChild(el);
  floaters.push({ el, p: worldPos.clone(), t: 0, life, rise });
}
export function updateFloaters(dt, camera) {
  const w = window.innerWidth, h = window.innerHeight;
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    f.t += dt;
    if (f.t > f.life) { f.el.remove(); floaters.splice(i, 1); continue; }
    _v.copy(f.p); _v.y += f.rise * (f.t / f.life);
    _v.project(camera);
    if (_v.z > 1) { f.el.style.display = 'none'; continue; }
    f.el.style.display = '';
    f.el.style.transform = `translate(${(_v.x * 0.5 + 0.5) * w}px, ${(-_v.y * 0.5 + 0.5) * h}px) translate(-50%, -50%)`;
    f.el.style.opacity = String(1 - Math.pow(f.t / f.life, 2));
  }
}

/* ---------------- Player ---------------- */
/**
 * new Player(engine, world, { color })
 *  .body  (physics Body; body.pos is sphere centre = feet + radius)
 *  .feet  (Vector3, read-only convenience)
 *  .yaw   facing angle (radians, 0 = facing -Z)
 *  .update(dt, wishDir: Vector3 planar world dir (len 0..1), opts)
 *  .jump(speed)
 *  .setArmTarget('L'|'R', worldPos|null)  — arms point at a world position (bending pose)
 *  .chest() / .hand('L'|'R') world positions
 */
export class Player {
  constructor(engine, world, o = {}) {
    this.engine = engine;
    this.world = world;
    this.radius = 0.45;
    this.height = 1.8;
    this.body = world.add(new Body({
      pos: o.pos || new THREE.Vector3(0, 0.45, 8), radius: this.radius, mass: 70,
      restitution: 0, friction: 0, drag: 0, collideBodies: false, userData: { player: true },
    }));
    this.yaw = Math.PI;
    this.targetYaw = this.yaw;
    this.speed = o.speed ?? 7;
    this.accel = o.accel ?? 60;
    this.airAccel = o.airAccel ?? 15;
    this.feet = new THREE.Vector3();
    this.hitFlash = 0;
    this.stun = 0;
    this.externalVel = new THREE.Vector3(); // knockback that decays

    const g = this.group = new THREE.Group();
    const robe = new THREE.MeshStandardMaterial({ color: o.color ?? 0xd9822b, roughness: 0.8 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xe6b98f, roughness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.9 });
    this.robeMat = robe;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 1.0, 12), robe);
    torso.position.y = 1.0; torso.castShadow = true;
    const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.3, 0.55, 12), dark);
    legs.position.y = 0.3; legs.castShadow = true;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), skin);
    head.position.y = 1.72; head.castShadow = true;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.12, 6), skin);
    nose.rotation.x = -Math.PI / 2; nose.position.set(0, 1.7, -0.23);
    const sash = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 6, 16), dark);
    sash.rotation.x = Math.PI / 2; sash.position.y = 0.72;
    g.add(torso, legs, head, nose, sash);
    // arms: pivot at shoulder, arm hangs along -Y
    this.arms = {};
    for (const side of ['L', 'R']) {
      const s = side === 'L' ? -1 : 1;
      const pivot = new THREE.Group();
      pivot.position.set(0.36 * s, 1.42, 0);
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.62, 8), robe);
      arm.position.y = -0.31; arm.castShadow = true;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), skin);
      hand.position.y = -0.66;
      pivot.add(arm, hand);
      g.add(pivot);
      this.arms[side] = { pivot, hand, target: null, quat: new THREE.Quaternion(), rest: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.15, 0, 0.18 * s)) };
      this.arms[side].quat.copy(this.arms[side].rest);
    }
    engine.scene.add(g);
    this._sync();
  }

  get pos() { return this.body.pos; }
  get vel() { return this.body.vel; }
  get grounded() { return this.body.grounded; }

  forward(out = new THREE.Vector3()) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out = new THREE.Vector3()) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }
  chest(out = new THREE.Vector3()) { return out.copy(this.feet).setY(this.feet.y + 1.25); }
  hand(side, out = new THREE.Vector3()) { return this.arms[side].hand.getWorldPosition(out); }

  /** face toward a planar world direction */
  faceDir(dir) { if (dir.x * dir.x + dir.z * dir.z > 1e-6) this.targetYaw = Math.atan2(-dir.x, -dir.z); }

  jump(speed = 9) {
    if (this.body.grounded) { this.body.vel.y = speed; this.body.grounded = false; return true; }
    return false;
  }

  knock(impulseVel) { this.body.vel.add(impulseVel); this.hitFlash = 0.25; }

  setArmTarget(side, worldPos) { this.arms[side].target = worldPos ? worldPos.clone() : null; }

  /**
   * opts: { speedMul=1, faceMove=true, rooted=false }
   */
  update(dt, wishDir, opts = {}) {
    const b = this.body;
    const sp = this.speed * (opts.speedMul ?? 1);
    const a = (b.grounded ? this.accel : this.airAccel) * dt;
    if (this.stun > 0) this.stun -= dt;
    const wx = this.stun > 0 ? 0 : wishDir.x * sp, wz = this.stun > 0 ? 0 : wishDir.z * sp;
    // accelerate horizontal velocity toward wish
    const dx = wx - b.vel.x, dz = wz - b.vel.z;
    const dl = Math.hypot(dx, dz);
    if (dl > 0) {
      const k = Math.min(1, a / dl);
      if (b.grounded || wishDir.lengthSq() > 0.01) { b.vel.x += dx * k; b.vel.z += dz * k; }
    }
    if ((opts.faceMove ?? true) && wishDir.lengthSq() > 0.01) this.faceDir(wishDir);
    // smooth yaw
    let dy = this.targetYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 14);
    if (this.hitFlash > 0) this.hitFlash -= dt;
    this._sync(dt);
  }

  _sync(dt = 0.016) {
    this.feet.copy(this.body.pos); this.feet.y -= this.radius;
    this.group.position.copy(this.feet);
    this.group.rotation.y = this.yaw;
    this.robeMat.emissive.setRGB(this.hitFlash > 0 ? 0.8 : 0, 0, 0);
    this.group.updateMatrixWorld();
    for (const side of ['L', 'R']) {
      const arm = this.arms[side];
      let target = arm.rest;
      if (arm.target) {
        // direction in group-local space
        _v.copy(arm.target);
        this.group.worldToLocal(_v);
        _v.sub(arm.pivot.position).normalize();
        _q.setFromUnitVectors(DOWN, _v);
        target = _q;
      }
      arm.quat.slerp(target, Math.min(1, dt * 18));
      arm.pivot.quaternion.copy(arm.quat);
    }
  }
}

/* ---------------- Training dummies ---------------- */
/**
 * new Dummies(engine, world, { positions: [Vector3...], hp: 100 })
 *  .list  — each { home, pos, vel, hp, maxHp, radius, height, tilt, ... }
 *  .hit(d, impulseVec, damage, point?)
 *  .processBodies(bodies, { minSpeed, damageScale, filter, onHit })  — element bodies vs dummies
 *  .radial(center, radius, force, damage)      — blast
 *  .push(point, radius, velDelta)              — wind / stream force (call per frame with dt-scaled vel)
 *  .update(dt)
 */
export class Dummies {
  constructor(engine, world, o = {}) {
    this.engine = engine; this.world = world;
    this.list = [];
    this.totalDamage = 0;
    this.listeners = [];
    const positions = o.positions || [
      new THREE.Vector3(0, 0, -10), new THREE.Vector3(-7, 0, -14), new THREE.Vector3(7, 0, -14),
      new THREE.Vector3(-14, 0, -4), new THREE.Vector3(15, 0, -6),
    ];
    const straw = new THREE.MeshStandardMaterial({ color: 0xc9a85a, roughness: 1 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 });
    for (const p of positions) {
      const g = new THREE.Group();
      const mat = straw.clone();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 1.3, 12), mat);
      body.position.y = 1.05; body.castShadow = true;
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), mat);
      head.position.y = 1.95; head.castShadow = true;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.5, 6), wood);
      post.position.y = 0.25;
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.12, 12), wood);
      base.position.y = 0.06; base.castShadow = true;
      const arms = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.1), wood);
      arms.position.y = 1.45;
      g.add(body, head, post, base, arms);
      // hp bar
      const barBg = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), new THREE.MeshBasicMaterial({ color: 0x220000, depthTest: false, transparent: true, opacity: 0.6 }));
      const bar = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.1), new THREE.MeshBasicMaterial({ color: 0x55dd55, depthTest: false }));
      barBg.renderOrder = 20; bar.renderOrder = 21;
      const barG = new THREE.Group(); barG.add(barBg, bar); barG.position.y = 2.55;
      g.add(barG);
      g.position.copy(p);
      engine.scene.add(g);
      this.list.push({
        group: g, mat, bar, barG, home: p.clone(), pos: p.clone(), vel: new THREE.Vector3(),
        hp: o.hp ?? 100, maxHp: o.hp ?? 100, radius: 0.55, height: 2.2,
        tilt: new THREE.Vector2(), tiltVel: new THREE.Vector2(), flash: 0, dead: 0,
        airborne: 0, cooldowns: new Map(), mover: null,
      });
    }
  }

  onHit(fn) { this.listeners.push(fn); }

  /** centre point of dummy torso */
  center(d, out = new THREE.Vector3()) { return out.copy(d.pos).setY(d.pos.y + 1.1); }

  hit(d, impulse, damage, point) {
    if (d.dead > 0) return;
    d.hp -= damage;
    this.totalDamage += damage;
    d.vel.addScaledVector(impulse, 1 / 60);
    // tilt away from impulse
    d.tiltVel.x += impulse.z * 0.02; d.tiltVel.y -= impulse.x * 0.02;
    d.flash = 0.15;
    const p = point || this.center(d);
    floatText(p, Math.round(damage).toString(), { color: damage > 25 ? '#ffcf4a' : '#ffffff', size: 14 + Math.min(26, damage * 0.4) });
    for (const fn of this.listeners) fn(d, damage, impulse);
    if (d.hp <= 0) {
      d.dead = 3;
      d.vel.addScaledVector(impulse, 1 / 30).add(new THREE.Vector3(0, 8, 0));
      floatText(p.clone().setY(p.y + 0.6), 'BROKEN', { color: '#ff7a5a', size: 22, life: 1.2 });
    }
  }

  processBodies(bodies, o = {}) {
    const minSpeed = o.minSpeed ?? 5, scale = o.damageScale ?? 1;
    for (const b of bodies) {
      if (!b.alive || (o.filter && !o.filter(b))) continue;
      for (const d of this.list) {
        if (d.dead > 0) continue;
        // capsule test: vertical segment from d.pos.y+0.3 to d.pos.y+2.1
        const cy = Math.max(d.pos.y + 0.3, Math.min(b.pos.y, d.pos.y + 2.1));
        _v.set(b.pos.x - d.pos.x, b.pos.y - cy, b.pos.z - d.pos.z);
        const rr = d.radius + b.radius;
        const dist2 = _v.lengthSq();
        if (dist2 > rr * rr) continue;
        const dist = Math.sqrt(dist2) || 0.001;
        _v.multiplyScalar(1 / dist); // normal from dummy to body
        _v2.copy(b.vel).sub(d.vel);
        const vn = _v2.dot(_v);
        // separate
        b.pos.addScaledVector(_v, rr - dist);
        const key = b.id;
        const cd = d.cooldowns.get(key) || 0;
        if (vn < -minSpeed && cd <= 0) {
          const speed = -vn;
          const dmg = Math.min(o.maxDamage ?? 80, 0.5 * b.mass * speed * speed * 0.02 * scale);
          const imp = _v2.copy(_v).multiplyScalar(-speed * b.mass * 2);
          imp.y = Math.abs(imp.y) * 0.3;
          this.hit(d, imp, dmg, b.pos);
          d.cooldowns.set(key, 0.3);
          if (o.onHit) o.onHit(d, b, dmg);
        }
        if (vn < 0) b.vel.addScaledVector(_v, -vn * (1 + (o.bounce ?? 0.3)));
      }
    }
  }

  radial(center, radius, force, damage) {
    for (const d of this.list) {
      if (d.dead > 0) continue;
      this.center(d, _v);
      const dist = _v.distanceTo(center);
      if (dist > radius) continue;
      const k = 1 - dist / radius;
      const dir = _v.sub(center).normalize(); dir.y = Math.max(dir.y, 0.25);
      this.hit(d, dir.multiplyScalar(force * k * 60), damage * k);
    }
  }

  /** Continuous push (wind / streams). velDelta is applied scaled by falloff. Returns number of dummies affected. */
  push(point, radius, velDelta, dps = 0, dt = 0) {
    let n = 0;
    for (const d of this.list) {
      if (d.dead > 0) continue;
      this.center(d, _v);
      const dist = _v.distanceTo(point);
      if (dist > radius + d.radius) continue;
      const k = 1 - Math.min(1, dist / (radius + d.radius));
      d.vel.addScaledVector(velDelta, k);
      d.tiltVel.x += velDelta.z * 0.05 * k; d.tiltVel.y -= velDelta.x * 0.05 * k;
      if (dps > 0) {
        d.dot = (d.dot || 0) + dps * dt * k;
        if (d.dot >= 4) { this.hit(d, new THREE.Vector3(), d.dot, null); d.dot = 0; }
      }
      n++;
    }
    return n;
  }

  /** nearest live dummy to a point */
  nearest(p, maxDist = Infinity) {
    let best = null, bd = maxDist;
    for (const d of this.list) { if (d.dead > 0) continue; const dd = d.pos.distanceTo(p); if (dd < bd) { bd = dd; best = d; } }
    return best;
  }

  update(dt) {
    const cam = this.engine.camera;
    for (const d of this.list) {
      for (const [k, v] of d.cooldowns) { if (v - dt <= 0) d.cooldowns.delete(k); else d.cooldowns.set(k, v - dt); }
      if (d.dead > 0) {
        d.dead -= dt;
        d.vel.y -= 22 * dt;
        d.pos.addScaledVector(d.vel, dt);
        if (d.pos.y < 0) { d.pos.y = 0; d.vel.multiplyScalar(0.5); d.vel.y = 0; }
        d.group.rotation.x += dt * 4;
        d.group.visible = d.dead > 0.4 || Math.floor(d.dead * 20) % 2 === 0;
        if (d.dead <= 0) {
          d.hp = d.maxHp; d.pos.copy(d.home); d.vel.set(0, 0, 0); d.group.rotation.set(0, 0, 0); d.group.visible = true;
          d.tilt.set(0, 0); d.tiltVel.set(0, 0);
        }
      } else {
        if (d.mover) {
          const m = d.mover; m.t = (m.t || 0) + dt * m.speed;
          d.home.copy(m.origin).addScaledVector(m.axis, Math.sin(m.t) * m.amp);
        }
        // knockback slide with friction and spring home
        d.vel.y -= 22 * dt;
        d.pos.addScaledVector(d.vel, dt);
        if (d.pos.y <= 0) { d.pos.y = 0; if (d.vel.y < 0) d.vel.y = 0; d.vel.x *= Math.max(0, 1 - 6 * dt); d.vel.z *= Math.max(0, 1 - 6 * dt); }
        _v.subVectors(d.home, d.pos); _v.y = 0;
        d.vel.addScaledVector(_v, (d.mover ? 8 : 1.5) * dt);
        // keep inside arena & out of boxes (cheap)
        const r = Math.hypot(d.pos.x, d.pos.z), R = this.world.arenaRadius - 1;
        if (r > R) { d.pos.x *= R / r; d.pos.z *= R / r; }
        // tilt spring
        d.tiltVel.x += (-d.tilt.x * 40 - d.tiltVel.x * 4) * dt;
        d.tiltVel.y += (-d.tilt.y * 40 - d.tiltVel.y * 4) * dt;
        d.tilt.x += d.tiltVel.x * dt; d.tilt.y += d.tiltVel.y * dt;
        d.tilt.x = Math.max(-1, Math.min(1, d.tilt.x)); d.tilt.y = Math.max(-1, Math.min(1, d.tilt.y));
        d.group.rotation.set(d.tilt.x, 0, d.tilt.y);
      }
      d.group.position.copy(d.pos);
      if (d.flash > 0) d.flash -= dt;
      d.mat.emissive.setRGB(d.flash > 0 ? 0.9 : 0, d.flash > 0 ? 0.3 : 0, 0);
      const f = Math.max(0, d.hp / d.maxHp);
      d.bar.scale.x = Math.max(0.001, f); d.bar.position.x = -(1 - f) / 2;
      d.bar.material.color.setHSL(0.33 * f, 0.8, 0.5);
      d.barG.quaternion.copy(cam.quaternion);
      // counter group rotation for bar
      d.barG.quaternion.premultiply(_q.copy(d.group.quaternion).invert());
    }
    updateFloaters(dt, cam);
  }
}
