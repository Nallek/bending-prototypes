// Stylized Martial Automata dummies, Volcanic Fire Wraiths, Stone Sentinels, and Gong-triggered Spirit Trial.
import * as THREE from 'three';
import { Body } from '../core/physics.js';
import { floatText } from '../core/actors.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _a = V(), _b = V(), _c = V(), _q = new THREE.Quaternion(), _ev = V(), _ep = V();

const addMat = (color, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending });

/** Dress up the default straw training dummies into lacquered wooden martial automata */
export function upgradeDummiesVisuals(dummies) {
  const lacquer = new THREE.MeshStandardMaterial({ color: 0x8c2f24, roughness: 0.42, metalness: 0.15 });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xb88b48, roughness: 0.35, metalness: 0.75 });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x6ef0d2 });
  for (const d of dummies.list) {
    d.mat.color.setHex(0xb89460);
    d.mat.roughness = 0.72;
    // Lacquer chest plate + jade target bullseye
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.62, 12), lacquer);
    chest.position.y = 1.15; chest.castShadow = true;
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.055, 6, 20), bronze);
    belt.rotation.x = Math.PI / 2; belt.position.y = 0.85;
    const pauldronL = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), bronze);
    pauldronL.position.set(-0.52, 1.48, 0); pauldronL.scale.set(1.1, 0.65, 1.1);
    const pauldronR = pauldronL.clone(); pauldronR.position.x = 0.52;
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.24, 14), lacquer);
    hat.position.y = 2.22; hat.castShadow = true;
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), coreMat);
    core.position.set(0, 1.18, 0.47);
    d.group.add(chest, belt, pauldronL, pauldronR, hat, core);
    d._dmg = 0; d._imp = V(); d._t = 0;
    d._burn = 0; d._chill = 0;
  }
}

export function createEnemySystem(G, { cam, player, sfxHelpers }) {
  const { scene, world, fx, dust, rings, sfx, hud, input: I } = G;
  const { steam, sparkle } = sfxHelpers;

  const enemies = [];
  const projectiles = []; // enemy fireballs + stone boulders

  const fbGeo = new THREE.SphereGeometry(0.36, 14, 10);
  const fbMat = new THREE.MeshBasicMaterial({ color: 0xffae45 });
  const rockProjGeo = new THREE.DodecahedronGeometry(0.44, 0);
  const rockProjMat = new THREE.MeshStandardMaterial({ color: 0x6f6254, roughness: 0.9, flatShading: true });

  const obsidianMat = new THREE.MeshStandardMaterial({ color: 0x2a1f24, roughness: 0.45, metalness: 0.4, flatShading: true });
  const graniteMat = new THREE.MeshStandardMaterial({ color: 0x6c655c, roughness: 0.88, flatShading: true });
  const runeMat = new THREE.MeshBasicMaterial({ color: 0x66f0b0 });

  function makeHealthBar(y) {
    const bg = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.13), new THREE.MeshBasicMaterial({ color: 0x1a0808, transparent: true, opacity: 0.65, depthTest: false }));
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.13), new THREE.MeshBasicMaterial({ color: 0xff7a2a, depthTest: false }));
    bg.renderOrder = 20; bar.renderOrder = 21;
    const g = new THREE.Group(); g.add(bg, bar); g.position.y = y;
    return { g, bar };
  }

  function spawnWraith(pos, { permanent = false, maxHp = 160 } = {}) {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe08a });
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.48, 16, 12), coreMat);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.86, 16, 12), addMat(0xff5218, 0.36));
    const chargeRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.15, 32), addMat(0xffc04a, 0));
    chargeRing.material.side = THREE.DoubleSide;
    const crown = new THREE.Group();
    const shards = [];
    for (let i = 0; i < 5; i++) {
      const sh = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), obsidianMat);
      sh.scale.set(0.7, 1.6, 0.7);
      crown.add(sh);
      shards.push(sh);
    }
    const light = new THREE.PointLight(0xff7828, 16, 15, 1.4);
    const hb = makeHealthBar(1.55);
    group.add(core, shell, chargeRing, crown, light, hb.g);
    scene.add(group);

    const e = {
      kind: 'wraith', permanent, group, core, coreMat, shell, chargeRing, crown, shards, light,
      bar: hb.bar, barG: hb.g,
      pos: pos.clone(), vel: V(), hp: maxHp, maxHp, radius: 1.1,
      fireT: 2.5 + Math.random() * 1.5, charge: 0, dead: 0, flash: 0, blind: false, lastSeen: V(),
      alive: true, seed: Math.random() * 6.28,
    };
    enemies.push(e);
    return e;
  }

  function spawnSentinel(pos, { maxHp = 220 } = {}) {
    const group = new THREE.Group();
    const bodyMat = graniteMat.clone();
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(0.85, 0), bodyMat);
    torso.position.y = 1.35; torso.scale.set(1.05, 1.15, 0.9); torso.castShadow = true;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.45, 0.5), bodyMat);
    head.position.y = 2.35; head.castShadow = true;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.1), runeMat);
    eye.position.set(0, 2.36, 0.24);
    const armL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 0.42), bodyMat);
    armL.position.set(-1.05, 1.35, 0); armL.castShadow = true;
    const armR = armL.clone(); armR.position.x = 1.05;
    const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), runeMat);
    rune.position.set(0, 1.4, 0.72);
    const hb = makeHealthBar(3.0);
    hb.bar.material.color.setHex(0x66e8a8);
    group.add(torso, head, eye, armL, armR, rune, hb.g);
    scene.add(group);

    const e = {
      kind: 'sentinel', permanent: false, group, bodyMat, armL, armR,
      bar: hb.bar, barG: hb.g,
      pos: pos.clone().setY(0), vel: V(), hp: maxHp, maxHp, radius: 1.15,
      fireT: 2.2 + Math.random() * 1.2, charge: 0, dead: 0, flash: 0, blind: false, lastSeen: V(),
      alive: true, seed: Math.random() * 6.28,
    };
    enemies.push(e);
    return e;
  }

  // Always have one ambient Fire Wraith in the courtyard
  const mainWraith = spawnWraith(V(-11, 2.5, -21), { permanent: true, maxHp: 160 });

  const trial = {
    active: false,
    wave: 0,
    kills: 0,
    score: 0,
    waveDelay: 0,
    startOrNext() {
      if (!this.active) {
        this.active = true;
        this.wave = 1;
        this.kills = 0;
        this.score = 0;
        this._spawnWave(1);
        hud.toast('SPIRIT TRIAL — WAVE 1', '#ffd76a');
      } else {
        // Ringing gong during active trial grants a brief chi surge!
        hud.toast('GONG RESONANCE!', '#ffd76a');
      }
    },
    _spawnWave(w) {
      const nWraith = Math.min(3, 1 + Math.floor((w + 1) / 2));
      const nSent = Math.min(3, Math.floor(w / 2) + (w >= 2 ? 1 : 0));
      for (let i = 0; i < nWraith; i++) {
        const a = (i / Math.max(1, nWraith)) * Math.PI - Math.PI * 0.95;
        const p = V(Math.cos(a) * 24, 2.6, Math.sin(a) * 20 - 4);
        const e = spawnWraith(p, { permanent: false, maxHp: 140 + w * 25 });
        rings.spawn(V(p.x, 0.1, p.z), { color: 0xff8838, maxRadius: 3.5, life: 0.6 });
        e.fireT = 1.6 + i * 0.8;
      }
      for (let i = 0; i < nSent; i++) {
        const a = ((i + 0.5) / Math.max(1, nSent)) * Math.PI - Math.PI;
        const p = V(Math.cos(a) * 22, 0, Math.sin(a) * 18 - 4);
        spawnSentinel(p, { maxHp: 190 + w * 35 });
        rings.spawn(V(p.x, 0.1, p.z), { color: 0x66e8a8, maxRadius: 3.5, life: 0.6 });
      }
    },
  };

  function explodeProjectile(p) {
    if (!p.alive) return;
    p.alive = false;
    const isFire = p.userData.fire;
    for (let k = 0; k < 14; k++) {
      _ev.set((Math.random() - 0.5) * 6, Math.random() * 4.5, (Math.random() - 0.5) * 6);
      if (isFire) fx.emit({ pos: p.pos, vel: _ev, color: Math.random() < 0.5 ? 0xff7a2a : 0xffd04a, size: 0.65 + Math.random() * 0.5, life: 0.42, drag: 2, gravity: 2 });
      else dust.emit({ pos: p.pos, vel: _ev, color: 0x8b7c68, size: 0.55 + Math.random() * 0.4, life: 0.55, drag: 1.5, gravity: -12, alpha: 0.85 });
    }
    sfx.play(isFire ? 'fire' : 'thud', { vol: 0.4, pitch: isFire ? 0.95 : 0.75, minGap: 0.05 });
  }

  function damageEnemy(e, dmg, point, elem = 'water') {
    if (!e.alive || e.dead > 0) return;
    // Elemental multipliers for rewarding cross-element skill
    let mult = 1;
    if (e.kind === 'wraith') {
      if (elem === 'water') mult = 1.45;
      else if (elem === 'fire') mult = 0.55; // blue plasma still hurts because its base dmg is huge
    } else if (e.kind === 'sentinel') {
      if (elem === 'earth' || elem === 'fire') mult = 1.3;
    }
    const finalDmg = dmg * mult;
    e.hp -= finalDmg;
    e.flash = 0.12;
    const col = mult > 1.2 ? '#7fe8ff' : mult < 0.7 ? '#ffaa70' : '#ffe688';
    floatText(point, Math.max(1, Math.round(finalDmg)).toString(), { color: col, size: 15 + Math.min(20, finalDmg * 0.55) });

    if (e.hp <= 0) {
      e.hp = 0;
      trial.kills++;
      trial.score += e.kind === 'sentinel' ? 150 : 100;
      if (e.kind === 'wraith') {
        steam(e.pos, 36, 3.0); sparkle(e.pos, 22, 0xffa040);
        sfx.play('fire', { vol: 0.8, pitch: 0.5 }); sfx.play('splash', { vol: 0.8, pitch: 0.6 });
        hud.toast('WRAITH EXTINGUISHED', '#9fe6ff');
      } else {
        dust.burst(V(e.pos.x, 1.4, e.pos.z), 36, { spread: 7, size: 0.85, life: 0.8, color: 0x8a7d6a, gravity: -12, alpha: 0.85 });
        sfx.play('thud', { vol: 0.9, pitch: 0.5 }); sfx.play('crack', { vol: 0.7, pitch: 0.8 });
        hud.toast('SENTINEL SHATTERED', '#8ef0c0');
      }
      cam.shake(0.32); G.hitStop = 0.07; I.rumble(0.85, 0.65, 220);

      if (e.permanent) {
        e.dead = 6.5;
        e.group.visible = false;
      } else {
        e.alive = false;
        scene.remove(e.group);
      }
    }
  }

  function updateEnemies(dt, t, { particles, isBlinding, onPlayerDamage }) {
    const chest = player.chest(_c);

    // Check trial wave completion
    if (trial.active) {
      const trialAlive = enemies.some(e => !e.permanent && e.alive);
      if (!trialAlive) {
        trial.waveDelay += dt;
        if (trial.waveDelay >= 2.2) {
          trial.waveDelay = 0;
          trial.wave++;
          trial._spawnWave(trial.wave);
          hud.toast(`SPIRIT TRIAL — WAVE ${trial.wave}`, '#ffd76a');
        }
      }
    }

    for (let idx = enemies.length - 1; idx >= 0; idx--) {
      const e = enemies[idx];
      if (!e.alive) { enemies.splice(idx, 1); continue; }
      if (e.dead > 0) {
        e.dead -= dt;
        if (e.dead <= 0) {
          const a = Math.random() * Math.PI * 2;
          e.pos.set(Math.cos(a) * 28, 2.5, Math.sin(a) * 28);
          e.hp = e.maxHp; e.vel.set(0, 0, 0); e.fireT = 2.8; e.charge = 0;
          e.group.visible = true;
          hud.toast('A Fire Wraith materializes', '#ffb070');
        }
        continue;
      }

      const dx = chest.x - e.pos.x, dz = chest.z - e.pos.z, dist = Math.hypot(dx, dz) || 1;
      // Line-of-sight blinding check (Mist OR Sandstorm!)
      let blindCount = 0;
      const sx = chest.x - e.pos.x, sy = chest.y - (e.pos.y + (e.kind === 'sentinel' ? 1.5 : 0)), sz = chest.z - e.pos.z;
      const sl2 = sx * sx + sy * sy + sz * sz || 1;
      for (const b of particles) {
        if (!isBlinding(b)) continue;
        const px = b.pos.x - e.pos.x, py = b.pos.y - e.pos.y, pz = b.pos.z - e.pos.z;
        const tt = clamp((px * sx + py * sy + pz * sz) / sl2, 0, 1);
        const qx = px - sx * tt, qy = py - sy * tt, qz = pz - sz * tt;
        if (qx * qx + qy * qy + qz * qz < 2.8) { blindCount++; if (blindCount >= 4) break; }
      }
      const wasBlind = e.blind;
      e.blind = blindCount >= 4;
      if (!e.blind) e.lastSeen.copy(chest);
      if (e.blind && !wasBlind) floatText(_a.copy(e.pos).setY(e.pos.y + 1.5), 'BLINDED!', { color: '#ffe088', size: 17 });

      if (e.kind === 'wraith') {
        const want = dist > 11 ? 2.1 : dist < 6.5 ? -1.4 : 0;
        // Orbit slightly for graceful hover motion
        const orbX = -dz / dist * 0.85, orbZ = dx / dist * 0.85;
        e.vel.x += (dx / dist * want + orbX - e.vel.x) * Math.min(1, dt * 1.4);
        e.vel.z += (dz / dist * want + orbZ - e.vel.z) * Math.min(1, dt * 1.4);
        e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
        e.pos.y += ((2.5 + Math.sin(t * 2.2 + e.seed) * 0.35) - e.pos.y) * Math.min(1, dt * 3);
        const r = Math.hypot(e.pos.x, e.pos.z); if (r > 36) { e.pos.x *= 36 / r; e.pos.z *= 36 / r; }

        // Telegraphed charge-up before firing
        e.fireT -= dt;
        if (e.fireT <= 0.7 && dist < 30) {
          e.charge = clamp((0.7 - e.fireT) / 0.7, 0, 1);
          e.chargeRing.material.opacity = e.charge * 0.75;
          e.chargeRing.scale.setScalar(1.8 - e.charge * 0.9);
          e.chargeRing.quaternion.copy(G.camera.quaternion).premultiply(_q.copy(e.group.quaternion).invert());
        } else {
          e.charge = 0;
          e.chargeRing.material.opacity = 0;
        }
        if (e.fireT <= 0 && dist < 30) {
          e.fireT = 2.6 + Math.random() * 1.3;
          e.charge = 0;
          _a.copy(e.blind ? e.lastSeen : chest);
          if (e.blind) { _a.x += (Math.random() - 0.5) * 8; _a.z += (Math.random() - 0.5) * 8; }
          _b.subVectors(_a, e.pos).normalize().multiplyScalar(8.5);
          const m = new THREE.Mesh(fbGeo, fbMat); scene.add(m);
          const fb = world.add(new Body({
            pos: e.pos.clone().addScaledVector(_b, 0.14), vel: _b, radius: 0.36, mass: 2,
            gravityScale: 0, drag: 0, restitution: 0.3, life: 7, mesh: m, userData: { fire: true, enemyProj: true },
          }));
          projectiles.push(fb);
          sfx.play('fire', { vol: 0.45, pitch: 1.25 });
        }

        // Wraith visuals
        if (e.flash > 0) e.flash -= dt;
        e.group.position.copy(e.pos);
        e.group.rotation.y = Math.atan2(dx, dz);
        const k = 0.78 + 0.22 * (e.hp / e.maxHp);
        e.core.scale.setScalar(k * (1 + Math.sin(t * 14 + e.seed) * 0.06 + e.charge * 0.25));
        e.shell.scale.setScalar(k * (1 + Math.sin(t * 7 + e.seed) * 0.08 + e.charge * 0.35));
        e.coreMat.color.setHex(e.flash > 0 ? 0xffffff : e.charge > 0.3 ? 0xfff4c4 : 0xffe08a);
        e.light.intensity = 14 + Math.sin(t * 18 + e.seed) * 4 + e.charge * 12;
        for (let i = 0; i < e.shards.length; i++) {
          const a = t * (2.1 + e.charge * 4) + (i / e.shards.length) * Math.PI * 2;
          e.shards[i].position.set(Math.cos(a) * (1.05 - e.charge * 0.2), Math.sin(t * 3 + i) * 0.28, Math.sin(a) * (1.05 - e.charge * 0.2));
          e.shards[i].rotation.set(t * 2 + i, a, 0);
        }
        if (Math.random() < 0.75) {
          _ev.set((Math.random() - 0.5) * 1.2, 1.6 + Math.random() * 1.4, (Math.random() - 0.5) * 1.2);
          _ep.set(e.pos.x + (Math.random() - 0.5) * 0.7, e.pos.y + (Math.random() - 0.3) * 0.5, e.pos.z + (Math.random() - 0.5) * 0.7);
          fx.emit({ pos: _ep, vel: _ev, color: Math.random() < 0.5 ? 0xff6e20 : 0xffcc48, size: 0.75 + Math.random() * 0.55, life: 0.42, drag: 1, gravity: 2, grow: 0.28 });
        }
      } else {
        // Stone Sentinel
        const want = dist > 8.5 ? 2.4 : dist < 5 ? -0.6 : 0.4;
        e.vel.x += (dx / dist * want - e.vel.x) * Math.min(1, dt * 2.5);
        e.vel.z += (dz / dist * want - e.vel.z) * Math.min(1, dt * 2.5);
        e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
        const r = Math.hypot(e.pos.x, e.pos.z); if (r > 36) { e.pos.x *= 36 / r; e.pos.z *= 36 / r; }

        e.fireT -= dt;
        if (e.fireT <= 0 && dist < 26) {
          e.fireT = 3.0 + Math.random() * 1.2;
          _a.copy(e.blind ? e.lastSeen : chest);
          if (e.blind) { _a.x += (Math.random() - 0.5) * 7; _a.z += (Math.random() - 0.5) * 7; }
          const launch = V(e.pos.x, 2.2, e.pos.z);
          _b.subVectors(_a, launch);
          const dHor = Math.hypot(_b.x, _b.z) || 1;
          const time = clamp(dHor / 13, 0.5, 1.8);
          const vel = V(_b.x / time, (_b.y + 0.5 * 14 * time * time) / time, _b.z / time);
          const m = new THREE.Mesh(rockProjGeo, rockProjMat); m.castShadow = true; scene.add(m);
          const bp = world.add(new Body({
            pos: launch, vel, radius: 0.42, mass: 5, gravityScale: 0.64, drag: 0.02,
            restitution: 0.25, life: 5, mesh: m, userData: { rockProj: true, enemyProj: true },
          }));
          projectiles.push(bp);
          sfx.play('thud', { vol: 0.5, pitch: 0.7 });
        }

        if (e.flash > 0) e.flash -= dt;
        e.group.position.copy(e.pos);
        e.group.rotation.y = Math.atan2(dx, dz);
        const bob = Math.abs(Math.sin(t * 4.5 + e.seed)) * 0.12;
        e.group.position.y = bob;
        e.armL.rotation.x = Math.sin(t * 4.5 + e.seed) * 0.35;
        e.armR.rotation.x = -Math.sin(t * 4.5 + e.seed) * 0.35;
        e.bodyMat.emissive.setHex(e.flash > 0 ? 0x604020 : 0x000000);
      }

      // Health bar billboard
      const f = Math.max(0, e.hp / e.maxHp);
      e.bar.scale.x = Math.max(0.001, f); e.bar.position.x = -(1 - f) * 0.65;
      e.barG.quaternion.copy(G.camera.quaternion).premultiply(_q.copy(e.group.quaternion).invert());
    }

    // Update enemy projectiles vs player & bending particles
    let pw = 0;
    for (let i = 0; i < projectiles.length; i++) {
      const p = projectiles[i];
      if (!p.alive) continue;
      projectiles[pw++] = p;
      const isFire = p.userData.fire;
      if (isFire) {
        _ev.set((Math.random() - 0.5) * 0.7, 0.8, (Math.random() - 0.5) * 0.7);
        fx.emit({ pos: p.pos, vel: _ev, color: Math.random() < 0.5 ? 0xff6218 : 0xffb848, size: 0.85, life: 0.32, drag: 1, gravity: 1, grow: 0.2 });
      } else if (p.mesh) {
        p.mesh.rotation.x += dt * 4; p.mesh.rotation.z += dt * 3;
      }

      // Check block/extinguish against player elemental particles
      let blocked = false;
      for (const b of particles) {
        const ud = b.userData;
        const rr = (ud.el === 'water' && ud.st === 0) ? 1.05 : 0.78;
        const dx = b.pos.x - p.pos.x, dy = b.pos.y - p.pos.y, dz = b.pos.z - p.pos.z;
        if (dx * dx + dy * dy + dz * dz < rr * rr) {
          blocked = true;
          if (isFire && ud.el === 'water') {
            if (ud.st === 2) { sparkle(p.pos, 10); sfx.play('ice', { vol: 0.6, pitch: 0.9 }); floatText(p.pos, 'BLOCKED', { color: '#bff0ff', size: 15 }); }
            else { steam(p.pos, 14, 1.9); sfx.play('splash', { vol: 0.4, pitch: 1.5 }); floatText(p.pos, 'STEAM!', { color: '#e8f4ff', size: 14 }); }
          } else {
            sparkle(p.pos, 8, 0xffd080); sfx.play('crack', { vol: 0.5, pitch: 1.1 });
            floatText(p.pos, 'DEFLECTED', { color: '#ffe090', size: 14 });
          }
          explodeProjectile(p);
          break;
        }
      }
      if (blocked) continue;

      // vs Player
      const px = chest.x - p.pos.x, py = (chest.y - 0.25) - p.pos.y, pz = chest.z - p.pos.z;
      if (px * px + py * py + pz * pz < 1.0) {
        onPlayerDamage(isFire ? 14 : 18, p.vel);
        explodeProjectile(p);
      }
    }
    projectiles.length = pw;
  }

  return { enemies, mainWraith, projectiles, trial, damageEnemy, explodeProjectile, updateEnemies };
}
