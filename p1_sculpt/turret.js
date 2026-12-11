// Boulder-lobbing practice turret: telegraphs, then lobs a ballistic boulder at the player's predicted position.
import * as THREE from 'three';

const _v = new THREE.Vector3();

export class Turret {
  constructor(G, pos, { interval = 4.5, onFire } = {}) {
    this.G = G;
    this.base = pos.clone();
    this.on = true;
    this.interval = interval;
    this.timer = 3.0;
    this.stun = 0;
    this.onFire = onFire;
    this.wobble = 0;
    G.engine.addBox(pos.x, 1, pos.z, 2.6, 2, 2.6, 0x7b6f5e);
    this.head = new THREE.Group();
    this.headPos = new THREE.Vector3(pos.x, 2.95, pos.z);
    this.head.position.copy(this.headPos);
    this.mat = new THREE.MeshStandardMaterial({ color: 0x5a4f44, roughness: 0.8, emissive: 0x000000 });
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.95, 18, 14), this.mat);
    ball.castShadow = true;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.3, 14, 1, true), this.mat);
    barrel.rotation.x = Math.PI / 2; barrel.position.z = -0.9; barrel.castShadow = true;
    this.glow = new THREE.Mesh(new THREE.CircleGeometry(0.38, 16), new THREE.MeshBasicMaterial({ color: 0xff6a2a, transparent: true, opacity: 0 }));
    this.glow.position.z = -1.5; this.glow.rotation.y = Math.PI;
    this.aim = new THREE.Group(); this.aim.add(ball, barrel, this.glow);
    this.aim.rotation.order = 'YXZ';
    this.head.add(this.aim);
    G.scene.add(this.head);
    this.radius = 1.0;
  }

  setOn(v) { this.on = v; this.timer = 2.0; }

  hit(strength) {
    this.stun = Math.min(6, 2.5 + strength * 0.05);
    this.wobble = 1;
    this.timer = Math.max(this.timer, this.stun + 1);
  }

  update(dt, playerFeet, playerVel) {
    const G = this.G;
    // aim at player
    _v.subVectors(playerFeet, this.headPos);
    const yaw = Math.atan2(-_v.x, -_v.z);
    if (this.stun > 0) {
      this.stun -= dt;
      this.aim.rotation.set(Math.sin(G.engine.time * 9) * 0.4 * this.wobble, yaw + Math.sin(G.engine.time * 6) * 0.6, 0);
      this.wobble = Math.max(0.2, this.wobble - dt * 0.4);
      this.mat.emissive.setRGB(0.1, 0.1, 0.25);
      if (Math.random() < dt * 8) G.fx.emit({ pos: _v.copy(this.headPos).add(new THREE.Vector3((Math.random() - .5) * 1.6, 1.0, (Math.random() - .5) * 1.6)), vel: new THREE.Vector3(0, 1.2, 0), color: 0x9fb4ff, size: 0.3, life: 0.6 });
      this.glow.material.opacity = 0;
      return;
    }
    this.aim.rotation.set(0.55, yaw, 0);
    if (!this.on) { this.mat.emissive.setRGB(0, 0, 0); this.glow.material.opacity = 0; return; }
    this.timer -= dt;
    const charge = Math.max(0, 1 - this.timer / 0.9);
    this.glow.material.opacity = charge;
    this.mat.emissive.setRGB(0.5 * charge, 0.15 * charge, 0);
    if (this.timer <= 0) {
      this.timer = this.interval * (0.85 + Math.random() * 0.3);
      // ballistic lob with lead
      const g = -G.world.gravity;
      const muzzle = new THREE.Vector3(0, 0.4, -1.6).applyEuler(this.aim.rotation).add(this.headPos);
      const dist = Math.hypot(playerFeet.x - muzzle.x, playerFeet.z - muzzle.z);
      const T = 1.35 + dist / 42;
      const target = playerFeet.clone().addScaledVector(playerVel, T * 0.6);
      target.x += (Math.random() - 0.5) * 1.5; target.z += (Math.random() - 0.5) * 1.5;
      target.y = 1.0;
      const vel = new THREE.Vector3((target.x - muzzle.x) / T, (target.y - muzzle.y + 0.5 * g * T * T) / T, (target.z - muzzle.z) / T);
      if (this.onFire) this.onFire(muzzle, vel, target, T);
      G.dust.burst(muzzle, 18, { color: 0x8a7a66, size: 0.6, life: 0.7, spread: 3, alpha: 0.6, grow: 2 });
      G.sfx.play('thud', { vol: 0.5, pitch: 1.4 });
      this.aim.position.set(0, 0, 0.4); // recoil
    }
    this.aim.position.multiplyScalar(Math.max(0, 1 - dt * 6));
  }
}
