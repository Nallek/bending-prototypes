// Sparring Master: circles you, dashes, throws slow telegraphed fireballs. Reuses core Player.
import * as THREE from 'three';
import { Player, floatText } from '../core/actors.js';
import { Shot } from './effects.js';

const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3(), _a = new THREE.Vector3();
const ZERO = new THREE.Vector3();

export class Master {
  constructor(G, C, pos) {
    this.G = G; this.C = C;
    this.p = new Player(G.engine, G.world, { color: 0x4a3a78, pos, speed: 5.2 });
    this.p.body.userData = { master: true };
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.21, 0.045, 6, 18), new THREE.MeshStandardMaterial({ color: 0xf2ead8, roughness: 0.6 }));
    band.rotation.x = Math.PI / 2; band.position.y = 1.8; this.p.group.add(band);
    const beard = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.35, 8), new THREE.MeshStandardMaterial({ color: 0xeeeeee, roughness: 1 }));
    beard.rotation.x = Math.PI; beard.position.set(0, 1.5, -0.17); this.p.group.add(beard);
    this.hp = this.maxHp = 360;
    this.strafe = 1; this.strafeT = 2;
    this.dash = 0; this.dashCd = 3; this.dashDir = new THREE.Vector3();
    this.atkCd = 3; this.tele = 0; this.teleMax = 0.85; this.down = 0;
    this.wish = new THREE.Vector3();
    this.round = 1;
  }
  get feet() { return this.p.feet; }

  takeHit(dir, knock, dmg, point, up = 0) {
    if (this.down > 0) return;
    this.hp -= dmg;
    _v.copy(dir).setY(0).normalize().multiplyScalar(knock);
    _v.y = up + (knock > 9 ? 2.5 : 0);
    this.p.knock(_v);
    if (_v.y > 0) this.p.body.grounded = false;
    this.p.stun = Math.max(this.p.stun, 0.12 + Math.min(0.6, dmg / 70));
    if (this.tele > 0 && dmg >= 12) { this.tele = 0; this.atkCd = 1.2; floatText(this.p.chest(_a).setY(this.p.feet.y + 2.3), 'INTERRUPTED', { color: '#9fe8ff', size: 18 }); }
    const p = point || this.p.chest(_a);
    floatText(p, Math.round(dmg).toString(), { color: dmg > 25 ? '#ffcf4a' : '#ffffff', size: 14 + Math.min(28, dmg * 0.4) });
    if (this.hp <= 0) {
      this.hp = 0; this.down = 3.4; this.tele = 0;
      this.p.setArmTarget('L', null); this.p.setArmTarget('R', null);
      this.G.hud.toast('MASTER DOWN!', '#ffd25a');
      this.G.sfx.play('thud', { vol: 1, pitch: 0.6 });
    }
  }

  update(dt, target, targetVel) {
    const p = this.p, G = this.G;
    if (this.down > 0) {
      this.down -= dt;
      p.update(dt, ZERO, { faceMove: false });
      p.group.rotation.x = Math.max(-1.4, p.group.rotation.x - dt * 5);
      if (this.down <= 0) {
        this.round++;
        this.hp = this.maxHp; p.group.rotation.x = 0;
        const a = Math.random() * Math.PI * 2;
        p.body.pos.set(target.x + Math.cos(a) * 10, 0.45, target.z + Math.sin(a) * 10);
        const R = G.world.arenaRadius - 3, rr = Math.hypot(p.body.pos.x, p.body.pos.z);
        if (rr > R) { p.body.pos.x *= R / rr; p.body.pos.z *= R / rr; }
        p.body.vel.set(0, 0, 0);
        G.rings.spawn(_a.copy(p.body.pos).setY(0.1), { color: '#b9a4ff', maxRadius: 3, life: 0.5 });
        G.hud.toast(`Master rises — round ${this.round}`, '#c9b8ff');
        this.atkCd = 2;
      }
      return;
    }
    _f.set(target.x - p.feet.x, 0, target.z - p.feet.z);
    const dist = _f.length() || 1;
    _f.multiplyScalar(1 / dist);
    _r.set(-_f.z, 0, _f.x);
    const enrage = this.hp < this.maxHp * 0.5 ? 0.75 : 1;
    let speedMul = 1;
    this.wish.set(0, 0, 0);
    if (this.tele > 0) {
      this.tele -= dt;
      speedMul = 0.3;
      this.wish.copy(_r).multiplyScalar(this.strafe * 0.4);
      const chest = p.chest(_a);
      _w.copy(chest).addScaledVector(_f, 3).setY(chest.y + 0.6);
      p.setArmTarget('R', _w); p.setArmTarget('L', _w);
      // telegraph: growing fire ball at the hand + ground warning ring
      const k = 1 - this.tele / this.teleMax;
      const hand = p.hand('R', _w);
      G.fx.emit({ pos: hand, vel: _v.set((Math.random() - .5), 1 + Math.random(), (Math.random() - .5)), color: 0xff8a30, size: 0.4 + k * 1.1, life: 0.25, drag: 2, grow: 0.4 });
      G.fx.emit({ pos: hand, vel: _v.set(0, 0, 0), color: 0xfff0b0, size: 0.3 + k * 0.6, life: 0.08 });
      if (Math.random() < 0.15) G.rings.spawn(_a.copy(p.feet).setY(0.08), { color: '#ff7a3a', maxRadius: 1.6, life: 0.3, opacity: 0.5 });
      if (this.tele <= 0) this._fire(target, targetVel, enrage);
    } else if (this.dash > 0) {
      this.dash -= dt;
      this.wish.copy(this.dashDir); speedMul = 2.7;
      if (Math.random() < 0.6) G.dust.emit({ pos: _a.copy(p.feet).setY(0.15), vel: _v.set((Math.random() - .5) * 2, 0.8, (Math.random() - .5) * 2), color: 0x9a8a72, size: 0.9, life: 0.5, drag: 2, grow: 1.8, alpha: 0.45 });
    } else {
      this.strafeT -= dt;
      if (this.strafeT <= 0) { if (Math.random() < 0.7) this.strafe *= -1; this.strafeT = 1.2 + Math.random() * 2.4; }
      const radial = Math.max(-1, Math.min(1, (dist - 8.5) * 0.35));
      this.wish.copy(_r).multiplyScalar(this.strafe * 0.8).addScaledVector(_f, radial);
      if (this.wish.lengthSq() > 1) this.wish.normalize();
      this.dashCd -= dt;
      if (this.dashCd <= 0) {
        const roll = Math.random();
        if (dist > 12 && roll < 0.4) this.dashDir.copy(_f);
        else if (dist < 5 && roll < 0.5) this.dashDir.copy(_f).negate();
        else this.dashDir.copy(_r).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
        this.dash = 0.22; this.dashCd = (2.5 + Math.random() * 3) * enrage;
        G.sfx.play('whoosh', { vol: 0.35, pitch: 0.7 });
      }
      this.atkCd -= dt;
      if (this.atkCd <= 0 && dist < 24 && p.stun <= 0) {
        this.tele = this.teleMax = 0.85 * (enrage < 1 ? 0.85 : 1);
        G.sfx.play('fire', { vol: 0.35, pitch: 0.55 });
      }
    }
    p.update(dt, this.wish, { faceMove: false, speedMul });
    p.faceDir(_f);
    if (this.tele <= 0 && this.down <= 0) { p.setArmTarget('R', null); p.setArmTarget('L', null); }
  }

  _fire(target, targetVel, enrage) {
    const p = this.p;
    const hand = p.hand('R', new THREE.Vector3());
    const aim = _a.set(target.x, target.y + 1.1, target.z);
    if (targetVel) aim.addScaledVector(targetVel, 0.35);
    const dir = aim.sub(hand).normalize();
    this.C.add(new Shot(this.C, { team: 'enemy', elem: 'fire', pos: hand.addScaledVector(dir, 0.4), vel: dir.multiplyScalar(10.5), r: 0.45, dmg: 8, knock: 10, life: 4.5, size: 1.0, big: true }));
    this.atkCd = (1.9 + Math.random() * 1.9) * enrage;
    this.G.sfx.play('fire', { vol: 0.6, pitch: 0.8 });
  }
}
