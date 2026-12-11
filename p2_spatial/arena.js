// Spirit Oasis Courtyard: carved temple floor, caustic pools, lotus fountain, fire braziers,
// pagoda pillars, swaying spirit willows, floating fireflies, and interactive Temple Gong.
import * as THREE from 'three';
import {
  makeCourtyardTextures,
  makeSanctuaryOverlayTexture,
  setupOasisEnvironment,
  createPoolMaterial,
} from './shaders.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function buildOasisArena(G) {
  const { scene, engine, fx, dust, rings, sfx } = G;
  const env = setupOasisEnvironment(engine.renderer, scene, engine.sun);

  // Replace default core ground material with carved courtyard flagstones + bump map
  const { map, bumpMap } = makeCourtyardTextures();
  for (const ch of scene.children) {
    if (ch.isMesh && ch.geometry?.type === 'CircleGeometry' && ch.rotation.x < -1.5) {
      ch.material.dispose();
      ch.material = new THREE.MeshStandardMaterial({
        map,
        bumpMap,
        bumpScale: 0.08,
        roughness: 0.78,
        metalness: 0.04,
      });
    }
    // Warm up distant mountain cones so they harmonize with golden-hour sunset
    if (ch.isMesh && ch.geometry?.type === 'ConeGeometry') {
      ch.material.color.setHex(0x556c78);
      ch.material.roughness = 0.96;
    }
  }

  // Concentric bronze & jade sanctuary medallion inlaid on floor
  const overlayTex = makeSanctuaryOverlayTexture();
  const inlay = new THREE.Mesh(
    new THREE.CircleGeometry(36, 64),
    new THREE.MeshStandardMaterial({
      map: overlayTex,
      transparent: true,
      roughness: 0.45,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  );
  inlay.rotation.x = -Math.PI / 2;
  inlay.position.y = 0.015;
  inlay.receiveShadow = true;
  scene.add(inlay);

  // Shared architectural materials
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x988e7e, roughness: 0.82, metalness: 0.04 });
  const darkStoneMat = new THREE.MeshStandardMaterial({ color: 0x625a4f, roughness: 0.88 });
  const jadeMat = new THREE.MeshStandardMaterial({ color: 0x2c7c72, roughness: 0.32, metalness: 0.18 });
  const bronzeMat = new THREE.MeshStandardMaterial({ color: 0x9c7642, roughness: 0.34, metalness: 0.78 });
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x6e4729, roughness: 0.85 });
  const bandMat = new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.42, metalness: 0.72 });
  const lilyMat = new THREE.MeshStandardMaterial({ color: 0x3a7a48, roughness: 0.65, side: THREE.DoubleSide });
  const lotusMat = new THREE.MeshStandardMaterial({ color: 0xffb7d5, emissive: 0x6b2848, emissiveIntensity: 0.45, roughness: 0.4 });
  const lotusCoreMat = new THREE.MeshBasicMaterial({ color: 0xffe488 });
  const lanternMat = new THREE.MeshBasicMaterial({ color: 0xffd280 });

  const sources = [];       // water sources (pools, fountain, barrels, puddles)
  const braziers = [];      // fire sources (4 courtyard braziers)
  const poolMats = [];      // shader materials updated every frame
  const lotuses = [];       // bobbing lily pads & blossoms
  const trees = [];         // swaying willow canopies
  let rippleIdx = 0;

  function addLotus(x, y, z, scale = 1) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const pad = new THREE.Mesh(new THREE.CircleGeometry(0.42 * scale, 16, 0.25, Math.PI * 1.85), lilyMat);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = Math.random() * 6;
    g.add(pad);
    if (Math.random() < 0.65) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pet = new THREE.Mesh(new THREE.ConeGeometry(0.08 * scale, 0.24 * scale, 5), lotusMat);
        pet.position.set(Math.cos(a) * 0.09 * scale, 0.08 * scale, Math.sin(a) * 0.09 * scale);
        pet.rotation.z = -Math.cos(a) * 0.6;
        pet.rotation.x = Math.sin(a) * 0.6;
        g.add(pet);
      }
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.06 * scale, 8, 6), lotusCoreMat);
      core.position.y = 0.09 * scale;
      g.add(core);
    }
    scene.add(g);
    lotuses.push({ g, baseY: y, phase: Math.random() * 6.28 });
  }

  function addPool(x, z, r, { isFountain = false } = {}) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    // Double carved stone curb
    const rimOuter = new THREE.Mesh(new THREE.TorusGeometry(r + 0.16, 0.26, 10, 56), stoneMat);
    rimOuter.rotation.x = Math.PI / 2; rimOuter.position.y = 0.14;
    rimOuter.castShadow = true; rimOuter.receiveShadow = true;
    const rimJade = new THREE.Mesh(new THREE.TorusGeometry(r - 0.02, 0.08, 8, 56), jadeMat);
    rimJade.rotation.x = Math.PI / 2; rimJade.position.y = 0.26;
    const bed = new THREE.Mesh(
      new THREE.CircleGeometry(r + 0.05, 48),
      new THREE.MeshStandardMaterial({ color: 0x1a343e, roughness: 0.95 })
    );
    bed.rotation.x = -Math.PI / 2; bed.position.y = 0.02; bed.receiveShadow = true;

    const wMat = createPoolMaterial(env.sunDir);
    poolMats.push(wMat);
    const water = new THREE.Mesh(new THREE.CircleGeometry(r - 0.02, 48), wMat);
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.18;
    water.renderOrder = 3;
    g.add(rimOuter, rimJade, bed, water);

    if (isFountain) {
      // Sculpted lotus-pedestal centerpiece
      const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 1.35, 12), stoneMat);
      ped.position.y = 0.68; ped.castShadow = true; ped.receiveShadow = true;
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.45, 0.4, 16), jadeMat);
      bowl.position.y = 1.48; bowl.castShadow = true;
      const finial = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.7, 8), bronzeMat);
      finial.position.y = 1.92; finial.castShadow = true;
      g.add(ped, bowl, finial);
      engine.boxes.push({ min: V(x - 0.85, 0, z - 0.85), max: V(x + 0.85, 1.8, z + 0.85) });
    }
    scene.add(g);

    const nLotus = isFountain ? 5 : Math.max(3, Math.round(r * 1.4));
    for (let i = 0; i < nLotus; i++) {
      const a = (i / nLotus) * Math.PI * 2 + Math.random() * 0.6;
      const rr = (isFountain ? 1.45 : 0.45) + Math.random() * (r - (isFountain ? 1.95 : 1.0));
      if (rr > 0.2 && rr < r - 0.45) addLotus(x + Math.cos(a) * rr, 0.21, z + Math.sin(a) * rr, 0.8 + Math.random() * 0.45);
    }

    sources.push({
      kind: 'pool', pos: V(x, 0, z), r, top: 0.22,
      cap: isFountain ? 320 : 240, amount: isFountain ? 320 : 240, regen: isFountain ? 7 : 4.5,
      acc: 0, water, mat: wMat, lo: 0.05, hi: 0.2, isFountain,
    });
  }

  function addBarrel(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.48, 1.15, 18, 1, true), woodMat);
    body.position.y = 0.575; body.castShadow = true; body.receiveShadow = true;
    const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.45, 1.12, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0x352211, side: THREE.BackSide }));
    inner.position.y = 0.575;
    const b1 = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.032, 6, 24), bandMat);
    b1.rotation.x = Math.PI / 2; b1.position.y = 0.28;
    const b2 = b1.clone(); b2.position.y = 0.88;
    const wMat = createPoolMaterial(env.sunDir);
    poolMats.push(wMat);
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.49, 20), wMat);
    water.rotation.x = -Math.PI / 2; water.position.y = 1.04;
    g.add(body, inner, b1, b2, water);
    scene.add(g);
    engine.boxes.push({ min: V(x - 0.5, 0, z - 0.5), max: V(x + 0.5, 1.15, z + 0.5) });
    sources.push({ kind: 'barrel', pos: V(x, 0, z), r: 0.5, top: 1.18, cap: 36, amount: 36, regen: 0.8, acc: 0, water, mat: wMat, lo: 0.25, hi: 1.04 });
  }

  function addBrazier(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.72, 0.9, 8), darkStoneMat);
    base.position.y = 0.45; base.castShadow = true; base.receiveShadow = true;
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.42, 0.42, 12), bronzeMat);
    dish.position.y = 1.08; dish.castShadow = true;
    const coals = new THREE.Mesh(
      new THREE.CylinderGeometry(0.68, 0.62, 0.14, 12),
      new THREE.MeshBasicMaterial({ color: 0xff6a1c })
    );
    coals.position.y = 1.24;
    const light = new THREE.PointLight(0xff8432, 14, 15, 1.5);
    light.position.y = 1.95;
    g.add(base, dish, coals, light);
    scene.add(g);
    engine.boxes.push({ min: V(x - 0.65, 0, z - 0.65), max: V(x + 0.65, 1.25, z + 0.65) });
    braziers.push({ pos: V(x, 1.35, z), r: 0.9, light, phase: Math.random() * 6.28, acc: 0 });
  }

  function addPagodaPillar(x, z, h = 6.2) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.6, 2.1), darkStoneMat);
    plinth.position.y = 0.3; plinth.castShadow = true; plinth.receiveShadow = true;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.78, h - 1.2, 12), stoneMat);
    shaft.position.y = 0.6 + (h - 1.2) / 2; shaft.castShadow = true; shaft.receiveShadow = true;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.82, 0.32, 12), bronzeMat);
    collar.position.y = h - 0.65;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1.75, 0.9, 4), jadeMat);
    cap.rotation.y = Math.PI / 4; cap.position.y = h - 0.05; cap.castShadow = true;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), bronzeMat);
    tip.position.y = h + 0.48;
    // Glowing hanging lantern on inner side facing arena center
    const toCenter = V(-x, 0, -z).normalize();
    const lan = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), lanternMat);
    lan.position.set(toCenter.x * 1.05, h - 1.35, toCenter.z * 1.05);
    g.add(plinth, shaft, collar, cap, tip, lan);
    scene.add(g);
    engine.boxes.push({ min: V(x - 0.95, 0, z - 0.95), max: V(x + 0.95, h, z + 0.95) });
  }

  function addBalustrade(x, z, w, d, h = 1.35) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
    wall.position.y = h / 2; wall.castShadow = true; wall.receiveShadow = true;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.16, 0.16, d + 0.16), jadeMat);
    cap.position.y = h + 0.08; cap.castShadow = true;
    g.add(wall, cap);
    scene.add(g);
    engine.boxes.push({ min: V(x - w / 2, 0, z - d / 2), max: V(x + w / 2, h + 0.16, z + d / 2) });
  }

  function addWillowTree(x, z, scale = 1) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * scale, 0.52 * scale, 4.4 * scale, 8), woodMat);
    trunk.position.y = 2.2 * scale; trunk.rotation.z = (Math.random() - 0.5) * 0.18; trunk.castShadow = true;
    g.add(trunk);

    const canopy = new THREE.Group();
    canopy.position.set(0, 4.4 * scale, 0);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6e52, roughness: 0.85, flatShading: true });
    const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x568d66, roughness: 0.8, flatShading: true });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const rad = (0.7 + Math.random() * 0.9) * scale;
      const blob = new THREE.Mesh(new THREE.DodecahedronGeometry((1.05 + Math.random() * 0.45) * scale, 0), i % 2 ? leafMat : leafLightMat);
      blob.position.set(Math.cos(a) * rad, (Math.random() - 0.2) * 0.7 * scale, Math.sin(a) * rad);
      blob.scale.set(1.1, 0.8, 1.1);
      blob.castShadow = true;
      canopy.add(blob);
      // Hanging willow vine curtain
      const vine = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * scale, 0.16 * scale, 2.2 * scale, 5), leafLightMat);
      vine.position.set(Math.cos(a) * (rad + 0.5 * scale), -1.1 * scale, Math.sin(a) * (rad + 0.5 * scale));
      canopy.add(vine);
    }
    g.add(canopy);
    scene.add(g);
    trees.push({ canopy, phase: Math.random() * 6.28 });
  }

  /* ---- Build the Courtyard Layout ---- */
  // Central Lotus Fountain & 3 Spirit Pools
  addPool(0, -1.5, 3.6, { isFountain: true });
  addPool(-11.5, 5.5, 3.0);
  addPool(12.5, 5.5, 3.0);
  addPool(-12.5, -13.5, 3.1);

  // Water Barrels
  addBarrel(6.5, 5.0);
  addBarrel(-6.5, 8.0);
  addBarrel(13.5, -9.5);

  // 4 Fire Braziers (cardinal diagonals)
  addBrazier(-6.5, -7.5);
  addBrazier(6.5, -7.5);
  addBrazier(-6.5, 4.5);
  addBrazier(6.5, 4.5);

  // 6 Pagoda Pillars framing the east/west flanks (leaving a clear north-south vista to the Temple Gong)
  const R = 24.5;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addPagodaPillar(Math.cos(a) * R, Math.sin(a) * R, 6.2);
  }

  // Low carved temple balustrades for tactical cover
  addBalustrade(-14.5, -2.5, 1.1, 5.6);
  addBalustrade(14.5, -2.5, 1.1, 5.6);
  addBalustrade(0, 15.5, 6.4, 1.1);

  // Outer rim Spirit Willows
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.12;
    const rr = 38.5 + (i % 2) * 3.5;
    addWillowTree(Math.cos(a) * rr, Math.sin(a) * rr, 0.95 + (i % 3) * 0.22);
  }

  /* ---- Interactive Bronze Temple Gong (Northern Terrace) ---- */
  const gongPos = V(0, 2.2, -25.5);
  const gongGroup = new THREE.Group();
  gongGroup.position.set(gongPos.x, 0, gongPos.z);
  const gPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 3.8, 10), woodMat);
  gPostL.position.set(-1.9, 1.9, 0); gPostL.castShadow = true;
  const gPostR = gPostL.clone(); gPostR.position.x = 1.9;
  const gBeam = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.34, 0.42), jadeMat);
  gBeam.position.set(0, 3.85, 0); gBeam.castShadow = true;
  const gPivot = new THREE.Group();
  gPivot.position.set(0, 3.6, 0);
  const gDiscMat = new THREE.MeshStandardMaterial({ color: 0xd8a648, roughness: 0.26, metalness: 0.86, emissive: 0x3a2406, emissiveIntensity: 0.25 });
  const gDisc = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.15, 0.14, 32), gDiscMat);
  gDisc.rotation.x = Math.PI / 2; gDisc.position.y = -1.45; gDisc.castShadow = true;
  const gBoss = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), gDiscMat);
  gBoss.position.set(0, -1.45, 0.08);
  gPivot.add(gDisc, gBoss);
  gongGroup.add(gPostL, gPostR, gBeam, gPivot);
  scene.add(gongGroup);
  engine.boxes.push({ min: V(-2.1, 0, -25.8), max: V(-1.7, 3.8, -25.2) });
  engine.boxes.push({ min: V(1.7, 0, -25.8), max: V(2.1, 3.8, -25.2) });

  const gong = {
    pos: gongPos,
    radius: 1.35,
    swing: 0,
    swingVel: 0,
    cd: 0,
    glow: 0,
    ring(impulse = 1) {
      if (this.cd > 0) return false;
      this.cd = 1.2;
      this.swingVel += 6.5 * Math.min(2, impulse);
      this.glow = 1.0;
      sfx.play('thud', { vol: 0.9, pitch: 0.45 });
      sfx.play('ice', { vol: 0.65, pitch: 0.55 });
      rings.spawn(V(gongPos.x, gongPos.y, gongPos.z + 0.3), { color: 0xffd76a, maxRadius: 8, life: 0.9, normal: V(0, 0, 1), opacity: 0.85 });
      fx.burst(gongPos, 32, { spread: 6, size: 0.55, life: 0.7, color: 0xffe07a, drag: 2.5 });
      return true;
    },
  };

  /* ---- Floating Spirit Fireflies ---- */
  const fireflyCount = 44;
  const ffPts = [];
  for (let i = 0; i < fireflyCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 4 + Math.random() * 28;
    ffPts.push({ x: Math.cos(a) * r, y: 0.7 + Math.random() * 3.8, z: Math.sin(a) * r, ph: Math.random() * 6.28, sp: 0.4 + Math.random() * 0.6 });
  }
  let ffAcc = 0;

  function addRipple(worldPos, t) {
    for (const s of sources) {
      if (!s.mat) continue;
      const dx = worldPos.x - s.pos.x, dz = worldPos.z - s.pos.z;
      if (dx * dx + dz * dz < (s.r + 0.8) ** 2) {
        const arr = s.mat.uniforms.uRipples.value;
        arr[rippleIdx % 4].set(worldPos.x, 0, worldPos.z, t);
        rippleIdx++;
      }
    }
  }

  let fountainAcc = 0;
  function updateArena(dt, t) {
    env.update(t);

    // Update animated pool shaders + fill levels
    for (const m of poolMats) m.uniforms.uTime.value = t;
    for (const s of sources) {
      const f = s.amount / s.cap;
      if (s.mat) s.mat.uniforms.uFill.value = f;
      if (s.water && s.lo !== undefined) s.water.position.y = s.lo + (s.hi - s.lo) * f;
    }

    // Central Lotus Fountain shimmering water arcs
    fountainAcc += dt * 18;
    while (fountainAcc >= 1) {
      fountainAcc -= 1;
      const a = Math.random() * Math.PI * 2;
      const p = V(Math.cos(a) * 0.18, 1.95, -1.5 + Math.sin(a) * 0.18);
      const v = V(Math.cos(a) * 1.45, 2.3 + Math.random() * 0.5, Math.sin(a) * 1.45);
      dust.emit({ pos: p, vel: v, color: 0xcff4ff, size: 0.24, life: 0.75, drag: 0.2, gravity: -11, alpha: 0.75 });
    }

    // Bobbing lotuses & swaying willows
    for (const l of lotuses) {
      l.g.position.y = l.baseY + Math.sin(t * 2.2 + l.phase) * 0.025;
      l.g.rotation.y = Math.sin(t * 0.6 + l.phase) * 0.08;
    }
    for (const tr of trees) {
      tr.canopy.rotation.z = Math.sin(t * 1.1 + tr.phase) * 0.035;
      tr.canopy.rotation.x = Math.cos(t * 0.9 + tr.phase) * 0.025;
    }

    // Flickering Fire Braziers
    for (const br of braziers) {
      br.light.intensity = 12 + Math.sin(t * 11 + br.phase) * 2.5 + Math.sin(t * 23 + br.phase) * 1.2;
      if (Math.random() < dt * 26) {
        fx.emit({
          pos: V(br.pos.x + (Math.random() - 0.5) * 0.65, br.pos.y, br.pos.z + (Math.random() - 0.5) * 0.65),
          vel: V((Math.random() - 0.5) * 0.7, 2.0 + Math.random() * 1.8, (Math.random() - 0.5) * 0.7),
          color: Math.random() < 0.45 ? 0xffd068 : 0xff6218,
          size: 0.45 + Math.random() * 0.45,
          life: 0.55 + Math.random() * 0.3,
          drag: 1.2,
          gravity: 1.5,
          grow: 0.25,
        });
      }
    }

    // Floating golden fireflies
    ffAcc += dt * 16;
    while (ffAcc >= 1) {
      ffAcc -= 1;
      const f = ffPts[Math.floor(Math.random() * ffPts.length)];
      const px = f.x + Math.sin(t * f.sp + f.ph) * 1.2;
      const py = f.y + Math.cos(t * f.sp * 1.3 + f.ph) * 0.45;
      const pz = f.z + Math.cos(t * f.sp * 0.8 + f.ph) * 1.2;
      fx.emit({ pos: V(px, py, pz), vel: V(0, 0.15, 0), color: 0xffe498, size: 0.22, life: 1.1, drag: 1, alpha: 0.75 });
    }

    // Gong pendulum physics
    if (gong.cd > 0) gong.cd -= dt;
    gong.swingVel += (-gong.swing * 22 - gong.swingVel * 2.2) * dt;
    gong.swing += gong.swingVel * dt;
    gPivot.rotation.x = gong.swing;
    if (gong.glow > 0) {
      gong.glow = Math.max(0, gong.glow - dt * 1.2);
      gDiscMat.emissiveIntensity = 0.25 + gong.glow * 1.6;
    }
  }

  return { sources, braziers, gong, env, addRipple, updateArena };
}
