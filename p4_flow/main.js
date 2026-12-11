// Prototype 4 — Martial Momentum Flow (Stance, Footwork & Drawn Gestures)
import * as THREE from 'three';
import { bootstrap } from '../core/game.js';
import { Player, floatText } from '../core/actors.js';
import { DuelCam } from '../core/cameras.js';
import { PAD } from '../core/input.js';
import { HandSpace, T, gestureLabel, shapePath } from './gesture.js';
import { HandHUD } from './hud2d.js';
import { Combat, Crescent, Shot, Jet, Bolt, GroundWave, Spike, Vortex, PAL } from './effects.js';
import { Master } from './master.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _p = new THREE.Vector3();
const _fwd = new THREE.Vector3(), _right = new THREE.Vector3(), _wish = new THREE.Vector3();

const STYLES = {
  fire: { name: 'FIRE — Northern Shaolin', color: PAL.fire.css, robe: 0xc94228, tip: 'Strike on the green BEAT arc to build HEAT; pause to BREATH then Thrust (jet) or slow-Thrust at max Heat (LIGHTNING).' },
  air: { name: 'AIR — Baguazhang', color: PAL.air.css, robe: 0xd99636, tip: 'Circle with footwork + hand to build PRESSURE; draw a CIRCLE for a Vortex; Space/A in mid-air for Air-Step.' },
  water: { name: 'WATER — Tai Chi', color: PAL.water.css, robe: 0x2b6cb8, tip: 'Hold Guard (RMB/LT) as a fireball arrives to ABSORB it into orbit, then strike to return superheated steam.' },
  earth: { name: 'EARTH — Hung Gar', color: PAL.earth.css, robe: 0x5c7a3e, tip: 'Hold Root (Ctrl/B) to plant your stance, then spend all FLOW on one devastating Thrust, Slam, or Rising Sweep.' },
};

const G = bootstrap({
  title: 'P4 · Martial Momentum Flow',
  tagline: 'Draw your strikes in hand-space — chain footwork and rhythm to amplify flow',
  concept: `<ul>
    <li><b>Draw strikes:</b> hold <b>LMB</b> (or <b>RT</b>) and sweep the mouse / right stick inside the hand circle — or snap a fast flick from centre. The element traces the exact arc you drew.</li>
    <li><b>Momentum &amp; Flow:</b> strafing around your target builds <b>spin</b>; stepping in builds <b>drive</b>. Strikes that continue your momentum multiply power up to <b>×3.0</b>; abrupt reversals fizzle unless you <b>Root</b>.</li>
    <li><b>4 Martial Styles (1–4 / D-pad):</b>
      <b>Fire</b> rewards steady tempo (on-beat → Heat → Breath Jet / slow-Thrust Lightning);
      <b>Air</b> rewards nonstop circular motion (Pressure → Vortex &amp; Air-Step);
      <b>Water</b> absorbs incoming fireballs while Guarding;
      <b>Earth</b> roots hard to cash in all Flow on one heavy strike.</li>
    <li><b>Sparring Master:</b> circles, dashes, and throws telegraphed fireballs you can parry with strikes or absorb with Water.</li>
  </ul>`,
  kbm: [
    ['Mouse', 'Move lead hand'],
    ['Hold LMB', 'Draw strike arc'],
    ['Fast flick', 'Quick strike'],
    ['WASD', 'Footwork / circle'],
    ['Q / E', 'Sidestep L / R'],
    ['Space', 'Dodge / Air-Step'],
    ['Ctrl (hold)', 'Root (cash-in Flow)'],
    ['RMB (hold)', 'Guard / Absorb'],
    ['1 / 2 / 3 / 4', 'Fire / Air / Water / Earth'],
    ['Tab', 'Cycle lock target'],
  ],
  pad: [
    ['RS', 'Lead hand position'],
    ['Hold RT', 'Draw strike (analog power)'],
    ['LS', 'Footwork / circle'],
    ['LB / RB', 'Sidestep L / R'],
    ['A', 'Dodge / Air-Step'],
    ['B (hold)', 'Root (cash-in Flow)'],
    ['LT (hold)', 'Guard / Absorb'],
    ['D-pad ↑→↓←', 'Fire / Air / Water / Earth'],
    ['R3', 'Cycle lock target'],
  ],
  pointerLock: true,
  crosshair: false,
  dummies: {
    positions: [
      new THREE.Vector3(-9, 0, -9),
      new THREE.Vector3(9, 0, -9),
      new THREE.Vector3(0, 0, -17),
    ],
  },
});

const player = new Player(G.engine, G.world, { pos: new THREE.Vector3(0, 0.45, 9), color: STYLES.fire.robe, speed: 7.4 });
const cam = new DuelCam(G.camera, { distance: 6.4, height: 2.9, side: 1.5 });
const C = new Combat(G, player);
const master = new Master(G, C, new THREE.Vector3(0, 0.45, -3));
const hand = new HandSpace();
const hud2d = new HandHUD();

// Register targets in Combat
const masterTarget = {
  kind: 'master', name: 'Sparring Master', r: 0.55, y0: 0.2, y1: 1.9,
  alive: () => master.down <= 0,
  base: () => master.feet,
  center: (out) => master.p.chest(out),
  hit: (dir, knock, dmg, pt, up) => master.takeHit(dir, knock, dmg, pt, up),
  push: (dv) => { master.p.body.vel.add(dv); },
};
C.targets.push(masterTarget);
G.dummies.list.forEach((d, i) => {
  C.targets.push({
    kind: 'dummy', name: `Dummy ${i + 1}`, r: d.radius, y0: 0.2, y1: 2.1,
    alive: () => d.dead <= 0,
    base: () => d.pos,
    center: (out) => G.dummies.center(d, out),
    hit: (dir, knock, dmg, pt, up) => {
      const imp = dir.clone().multiplyScalar(knock * 60);
      imp.y += up * 60;
      G.dummies.hit(d, imp, dmg, pt);
    },
    push: (dv) => { d.vel.add(dv); },
  });
});

// Lock-on ring indicator
const lockRing = new THREE.Mesh(
  new THREE.RingGeometry(0.75, 0.92, 32),
  new THREE.MeshBasicMaterial({ color: 0xffc864, side: THREE.DoubleSide, transparent: true, opacity: 0.75, depthWrite: false })
);
lockRing.rotation.x = -Math.PI / 2;
lockRing.position.y = 0.06;
G.scene.add(lockRing);

// Root ground ring around player
const rootRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1.15, 32),
  new THREE.MeshBasicMaterial({ color: 0xc79a62, side: THREE.DoubleSide, transparent: true, opacity: 0, depthWrite: false })
);
rootRing.rotation.x = -Math.PI / 2;
rootRing.position.y = 0.05;
G.scene.add(rootRing);

// Water guard / orbit visual orbs
const orbitMeshes = [];
const orbGeo = new THREE.SphereGeometry(0.24, 12, 10);
function syncOrbitMeshes(t) {
  while (orbitMeshes.length < state.orbit.length) {
    const m = new THREE.Mesh(orbGeo, C.mat.water.clone());
    G.scene.add(m);
    orbitMeshes.push(m);
  }
  while (orbitMeshes.length > state.orbit.length) {
    const m = orbitMeshes.pop();
    G.scene.remove(m);
    m.material.dispose();
  }
  const chest = player.chest(_p);
  for (let i = 0; i < orbitMeshes.length; i++) {
    const a = t * 3.8 + (i * Math.PI * 2) / orbitMeshes.length;
    const m = orbitMeshes[i];
    m.position.set(chest.x + Math.cos(a) * 1.15, chest.y + Math.sin(t * 5 + i) * 0.18, chest.z + Math.sin(a) * 1.15);
    const kind = state.orbit[i].kind;
    m.material.color.setHex(kind === 'fire' ? 0xff9a40 : 0x5fc0ff);
    if (Math.random() < 0.4) C.emit(kind === 'fire' ? 'steam' : 'water', m.position, 0.35, 0.8, 1);
  }
}

// Meters & loops
const mFlow = G.hud.meter('Flow ×1.0', '#ffd75a');
const mStyle = G.hud.meter('Fire Heat', '#ff8a3a');
const mMaster = G.hud.meter('Master HP', '#b68fff');
const fireLoop = G.sfx.loop('fire');
const windLoop = G.sfx.loop('wind');

const state = {
  style: 'fire',
  lockIdx: 0,            // index into C.targets, or -1 for unlocked
  spin: 0,               // -1..1 (+1 CW)
  drive: 0,              // 0..1
  flow: 0,               // 0..1 -> mult 1..3
  flowIdle: 0,
  rootK: 0,              // 0..1
  guarding: false,
  heat: 0,               // Fire 0..1
  pressure: 0,           // Air 0..1
  orbit: [],             // Water absorbed/conjured orbs: { kind: 'fire'|'water', speed }
  tempo: { since: 1.0, streak: 0, flash: 0, flashColor: '#7dff8c' },
  dodgeT: 0, dodgeCd: 0, dodgeDir: new THREE.Vector3(),
  airSteps: 0,
  lastHookDir: 0, lastHookT: -10,
  lastLabel: 'Draw a stroke to bend',
  lastDetail: '',
  pulse: false,
  armPoseT: 0, armTarget: new THREE.Vector3(),
  activeJet: false,
  strokes: 0,
  hits: 0,
  absorbs: 0,
};

function currentTarget() {
  if (state.lockIdx < 0 || state.lockIdx >= C.targets.length) return null;
  const t = C.targets[state.lockIdx];
  if (t && t.alive()) return t;
  // fallback to any alive target
  for (let i = 0; i < C.targets.length; i++) {
    if (C.targets[i].alive()) { state.lockIdx = i; return C.targets[i]; }
  }
  return null;
}

function cycleLock() {
  const n = C.targets.length;
  for (let step = 1; step <= n + 1; step++) {
    const next = (state.lockIdx + step + 1) % (n + 1) - 1; // includes -1 (free)
    if (next === -1) { state.lockIdx = -1; G.hud.toast('Lock OFF', '#ccc'); return; }
    if (C.targets[next].alive()) {
      state.lockIdx = next;
      G.hud.toast(`Locked: ${C.targets[next].name}`, '#ffd27a');
      return;
    }
  }
}

function setStyle(s) {
  if (!STYLES[s] || state.style === s) return;
  state.style = s;
  player.robeMat.color.setHex(STYLES[s].robe);
  mStyle.color(STYLES[s].color);
  G.hud.toast(STYLES[s].name, STYLES[s].color);
  G.rings.spawn(_p.copy(player.feet).setY(0.1), { color: STYLES[s].color, maxRadius: 2.6, life: 0.35 });
  G.sfx.play('pop', { vol: 0.5, pitch: 1.1 });
}

function flowMult() { return 1 + state.flow * 2; }

function aimBasis(fwdOut, rightOut) {
  const t = currentTarget();
  if (t) {
    const b = t.base();
    fwdOut.set(b.x - player.feet.x, 0, b.z - player.feet.z);
    if (fwdOut.lengthSq() < 1e-4) cam.flatForward(fwdOut);
    else fwdOut.normalize();
  } else {
    cam.flatForward(fwdOut);
  }
  rightOut.set(-fwdOut.z, 0, fwdOut.x);
}

// Combat callbacks
C.onPlayerHit = (shot) => {
  const k = state.guarding ? 0.35 : 1;
  _v.copy(shot.vel).setY(0).normalize().multiplyScalar(shot.knock * 0.7 * k);
  _v.y = state.guarding ? 0.5 : 2.5;
  if (state.rootK >= 0.8) { _v.multiplyScalar(0.15); floatText(player.chest(_p), 'ROOTED', { color: '#e8c48e', size: 16 }); }
  else {
    player.knock(_v);
    state.flow = Math.max(0, state.flow - 0.35 * k);
    cam.shake(0.35 * k);
    G.input.rumble(0.7 * k, 0.5 * k, 140);
  }
};
C.onParry = () => {
  state.flow = Math.min(1, state.flow + 0.15);
  state.pulse = true;
  floatText(player.chest(_p).setY(player.feet.y + 2.1), 'PARRY!', { color: '#ffe588', size: 18 });
};
C.onHit = (t, dmg) => {
  state.hits++;
  cam.shake(Math.min(0.45, 0.08 + dmg * 0.006));
  G.input.rumble(Math.min(1, 0.25 + dmg * 0.012), Math.min(1, 0.2 + dmg * 0.01), 90);
};

/* ---------------- Stroke Execution ---------------- */
function onStroke(g) {
  const now = G.engine.time;
  const label = gestureLabel(g);
  const tr = hand.trails[hand.trails.length - 1];
  if (tr) tr.label = g.type ? label : (g.reason || '?');

  if (!g.type) {
    state.lastLabel = g.reason || 'Unclear stroke';
    state.lastDetail = 'Draw a clearer thrust, hook, slam, sweep, or circle';
    G.sfx.play('pop', { vol: 0.2, pitch: 0.5 });
    return;
  }

  state.strokes++;
  aimBasis(_fwd, _right);
  player.faceDir(_fwd);

  // Analog trigger boost on gamepad
  const rtScale = g.device === 'pad' && g.rtPeak > 0.1 ? (0.65 + 0.45 * g.rtPeak) : 1;
  let power = Math.min(1.25, g.power * rtScale);

  // 1) Evaluate momentum continuation vs reversal vs root cash-in
  let mult = flowMult();
  let flowNote = '';
  let fizzled = false;
  const rooted = state.rootK >= 0.75;

  if (rooted) {
    mult = 1.15 + state.flow * 2.4;
    state.flow = Math.max(0.15, state.flow * 0.2);
    state.rootK = 0;
    flowNote = 'ROOT CASH-IN';
    G.hud.toast(`ROOT STRIKE ×${mult.toFixed(1)}`, '#e8c48e');
    G.rings.spawn(_p.copy(player.feet).setY(0.08), { color: '#e8c48e', maxRadius: 4.0, life: 0.45 });
  } else {
    let aligned = false;
    let reversed = false;
    if (g.type === T.HOOK) {
      const altChain = (now - state.lastHookT < 1.15) && g.dir === -state.lastHookDir;
      if (Math.abs(state.spin) > 0.18 && Math.sign(state.spin) === g.dir) aligned = true;
      else if (altChain) aligned = true;
      else if (Math.abs(state.spin) > 0.45 && Math.sign(state.spin) === -g.dir) reversed = true;
      state.spin = Math.max(-1, Math.min(1, state.spin * 0.5 + g.dir * 0.55));
      state.lastHookDir = g.dir; state.lastHookT = now;
    } else if (g.type === T.CIRCLE) {
      if (Math.abs(state.spin) > 0.18 && Math.sign(state.spin) === g.dir) aligned = true;
      else if (Math.abs(state.spin) > 0.55 && Math.sign(state.spin) === -g.dir) reversed = true;
      else aligned = state.style === 'air';
      state.spin = Math.max(-1, Math.min(1, state.spin * 0.4 + g.dir * 0.7));
    } else if (g.type === T.THRUST) {
      if (state.drive > 0.18) aligned = true;
    } else if (g.type === T.RISING || g.type === T.SLAM) {
      if (state.flow > 0.15 || state.drive > 0.15 || Math.abs(state.spin) > 0.25) aligned = true;
    }

    if (reversed) {
      fizzled = true;
      mult = 0.45;
      state.flow = Math.max(0, state.flow - 0.45);
      flowNote = 'FIZZLED (broke spin)';
      G.hud.toast('MOMENTUM BROKEN', '#ff7b7b');
    } else if (aligned) {
      const prevTier = Math.floor(flowMult());
      state.flow = Math.min(1, state.flow + 0.18 + power * 0.1);
      mult = flowMult();
      state.pulse = true;
      flowNote = 'FLOW CHAIN';
      const newTier = Math.floor(mult);
      if (newTier > prevTier && newTier >= 2) G.hud.toast(`FLOW ×${newTier}!`, '#ffd75a');
    } else {
      state.flow = Math.min(1, state.flow + 0.08);
      mult = flowMult();
    }
  }
  state.flowIdle = 0;

  // Arm pose toward end of stroke in world space
  const endPt = g.path[g.path.length - 1] || { x: 0, y: 0.5 };
  state.armTarget.copy(player.chest(_p)).addScaledVector(_fwd, 2.5).addScaledVector(_right, endPt.x * 1.5);
  state.armTarget.y += endPt.y * 1.2;
  state.armPoseT = 0.28;

  if (fizzled) {
    const chest = player.chest(_p).addScaledVector(_fwd, 0.9);
    C.burst(state.style, chest, 8, 2, 0.35);
    G.sfx.play('pop', { vol: 0.35, pitch: 0.55 });
    state.lastLabel = `${label} — FIZZLE`;
    state.lastDetail = `power ${(power * 100).toFixed(0)}% · ×${mult.toFixed(1)} · ${flowNote}`;
    return;
  }

  // 2) Dispatch by style
  const origin = player.chest(new THREE.Vector3()).addScaledVector(_fwd, 0.9);
  let styleNote = '';

  if (state.style === 'fire') {
    const dtBeat = state.tempo.since;
    state.tempo.since = 0;
    const onBeat = dtBeat >= 0.33 && dtBeat <= 0.62;
    const breath = dtBeat >= 0.8;
    const rushed = dtBeat < 0.33;

    // Lightning check: max heat + slow straight long thrust
    if (state.heat >= 0.82 && g.type === T.THRUST && g.T >= 0.36 && g.L >= 0.65 && g.straight >= 0.8) {
      fireLightning(origin, mult);
      state.heat = 0.05;
      state.tempo.streak = 0;
      state.tempo.flash = 1; state.tempo.flashColor = '#cfe6ff';
      styleNote = 'LIGHTNING!';
    } else if (breath && g.type === T.THRUST && state.heat >= 0.4) {
      // Breath-focused Jet
      const jetDmg = (48 + state.heat * 36) * mult;
      state.activeJet = true;
      C.add(new Jet(C, {
        elem: 'fire', dur: 0.65 + state.heat * 0.35, len: 13 + state.heat * 7, dps: jetDmg, knock: 14, width: 0.85,
        getOrigin: (out) => player.hand('R', out),
        getDir: (out) => { aimBasis(out, _w); out.y = 0.02; return out.normalize(); },
        onEnd: () => { state.activeJet = false; },
      }));
      state.heat = Math.max(0, state.heat - 0.35);
      state.tempo.flash = 1; state.tempo.flashColor = '#8fc8ff';
      G.hud.toast('BREATH JET!', '#9fe0ff');
      G.sfx.play('fire', { vol: 0.95, pitch: 0.7 });
      cam.shake(0.32);
      G.input.rumble(0.7, 0.5, 220);
      styleNote = 'BREATH JET';
    } else {
      let beatMul = 1;
      if (onBeat) {
        state.tempo.streak++;
        state.heat = Math.min(1, state.heat + 0.22);
        beatMul = 1.25;
        state.tempo.flash = 1; state.tempo.flashColor = '#7dff8c';
        styleNote = `ON BEAT (${state.tempo.streak})`;
        if (state.tempo.streak >= 3 && state.tempo.streak % 2 === 1) G.hud.toast(`CADENCE ×${state.tempo.streak}`, '#7dff8c');
      } else if (rushed) {
        state.tempo.streak = 0;
        state.heat = Math.max(0, state.heat - 0.08);
        beatMul = 0.65;
        state.tempo.flash = 1; state.tempo.flashColor = '#ff7070';
        styleNote = 'RUSHED';
      } else {
        state.tempo.streak = 0;
        state.heat = Math.min(1, state.heat + 0.08);
        styleNote = breath ? 'BREATH' : 'STEADY';
      }
      const pwr = power * mult * beatMul * (1 + state.heat * 0.35);
      fireStrike(g, origin, pwr);
    }
  } else if (state.style === 'air') {
    const pwr = power * mult * (0.6 + state.pressure * 0.95);
    airStrike(g, origin, pwr);
    styleNote = `PRESSURE ${(state.pressure * 100).toFixed(0)}%`;
  } else if (state.style === 'water') {
    styleNote = waterStrike(g, origin, power * mult);
  } else if (state.style === 'earth') {
    const eMul = rooted ? 1.75 : 0.45;
    earthStrike(g, origin, power * mult * eMul, rooted);
    styleNote = rooted ? 'ROOTED EARTH' : 'UNROOTED (hold Ctrl/B)';
  }

  state.lastLabel = `${label}${styleNote ? ' · ' + styleNote : ''}`;
  state.lastDetail = `power ${(power * 100).toFixed(0)}% · ×${mult.toFixed(1)}${flowNote ? ' · ' + flowNote : ''}`;
}

function fireLightning(origin, mult) {
  const t = currentTarget();
  let end;
  if (t) {
    end = t.center(new THREE.Vector3());
  } else {
    const hit = G.world.raycast(origin, _fwd, 32, { bodies: false });
    end = hit ? hit.point : origin.clone().addScaledVector(_fwd, 28);
  }
  const dir = end.clone().sub(origin).normalize();
  const len = origin.distanceTo(end);
  C.add(new Bolt(C, origin, end, { life: 0.42 }));
  C.doFlash(origin, 0xcce8ff, 140);
  C.doFlash(end, 0xcce8ff, 140);
  // Damage everything along the bolt
  const dmg = 78 * mult;
  for (const tgt of C.targets) {
    if (!tgt.alive()) continue;
    tgt.center(_p);
    _w.subVectors(_p, origin);
    const proj = Math.max(0, Math.min(len + 1, _w.dot(dir)));
    _w.addScaledVector(dir, -proj);
    if (_w.lengthSq() < (tgt.r + 1.1) ** 2) {
      C.hit(tgt, dir.clone(), 16, dmg, _p.clone(), 3.5);
    }
  }
  C.cancelEnemyShotsSeg(origin, dir, len, 1.3);
  G.hitStop = 0.12;
  cam.shake(0.65);
  G.sfx.play('zap', { vol: 1.0, pitch: 1.0 });
  G.input.rumble(1, 0.9, 260);
  G.hud.toast('⚡ LIGHTNING!', '#d6ecff');
}

function fireStrike(g, origin, pwr) {
  const dmg = 11 * pwr;
  if (g.type === T.THRUST) {
    C.add(new Shot(C, {
      team: 'player', elem: 'fire', pos: origin, vel: _fwd.clone().multiplyScalar(22 + pwr * 5),
      r: 0.34 + Math.min(0.28, pwr * 0.08), dmg: dmg * 1.25, knock: 8 + pwr * 3, life: 2.2, splash: 1.8, big: pwr > 1.8,
    }));
    G.sfx.play('fire', { vol: 0.75, pitch: 1.15 });
  } else if (g.type === T.SLAM) {
    C.add(new GroundWave(C, {
      elem: 'fire', origin: player.feet, dir: _fwd, speed: 18 + pwr * 4, range: 13 + pwr * 3,
      width: 1.6 + pwr * 0.35, dmg: dmg * 1.2, knock: 10, up: 4.5, size: 1 + pwr * 0.25,
    }));
    G.rings.spawn(_p.copy(player.feet).setY(0.08), { color: PAL.fire.css, maxRadius: 3.0, life: 0.3 });
    G.sfx.play('fire', { vol: 0.85, pitch: 0.75 });
  } else if (g.type === T.CIRCLE) {
    C.radial(player.chest(_p), 4.5 + pwr * 1.1, 12 + pwr * 3, dmg * 1.15, 2.5);
    C.cancelEnemyShots(player.chest(_p), 5.0);
    G.rings.spawn(_p.copy(player.feet).setY(0.8), { color: PAL.fire.css, maxRadius: 5.5 + pwr, life: 0.4 });
    C.burst('fire', player.chest(_p), 42, 8, 0.8);
    G.sfx.play('fire', { vol: 0.9, pitch: 0.9 });
  } else {
    // HOOK or RISING SWEEP -> exact drawn Crescent!
    C.add(new Crescent(C, {
      elem: 'fire', path: g.path, origin, fwd: _fwd, right: _right,
      S: 1.25 + Math.min(0.9, pwr * 0.25), sweep: 0.14, speed: 19 + pwr * 4, range: 14 + pwr * 3,
      hitR: 0.75 + pwr * 0.15, dmg, knock: 7 + pwr * 2.5, lateral: g.dir * 0.35,
      up: g.type === T.RISING ? 4.5 : 0.6, grow: 0.65, rise: g.type === T.RISING ? 0.12 : 0, size: 0.65 + pwr * 0.15,
    }));
    G.sfx.play('fire', { vol: 0.7, pitch: 1.0 });
  }
  cam.shake(Math.min(0.35, 0.08 + pwr * 0.07));
  G.input.rumble(Math.min(0.8, 0.2 + pwr * 0.18), 0.3, 95);
}

function airStrike(g, origin, pwr) {
  const dmg = 5.5 * pwr;
  if (g.type === T.CIRCLE) {
    const center = player.feet.clone().addScaledVector(_fwd, 6.5);
    C.add(new Vortex(C, {
      elem: 'air', center, radius: 3.4 + state.pressure * 2.2, life: 2.2 + state.pressure * 1.2,
      pull: 18 + pwr * 6, dmg: 3 + pwr * 2, spin: g.dir || 1,
    }));
    state.pressure = Math.max(0, state.pressure - 0.35);
    G.hud.toast('AIR VORTEX!', '#bfe8ff');
    G.sfx.play('whoosh', { vol: 0.95, pitch: 0.65 });
  } else if (g.type === T.THRUST) {
    C.add(new Shot(C, {
      team: 'player', elem: 'air', pos: origin, vel: _fwd.clone().multiplyScalar(28 + pwr * 6),
      r: 0.55 + pwr * 0.12, dmg: dmg * 0.9, knock: 16 + pwr * 6, up: 3.2, life: 1.4, splash: 2.4,
    }));
    G.sfx.play('whoosh', { vol: 0.8, pitch: 1.35 });
  } else if (g.type === T.SLAM) {
    C.add(new GroundWave(C, {
      elem: 'air', origin: player.feet, dir: _fwd, speed: 24, range: 15, width: 2.6,
      dmg: dmg * 0.8, knock: 16 + pwr * 4, up: 6.5, size: 1.1,
    }));
    if (!player.grounded) { player.body.vel.y = Math.max(player.body.vel.y, 9); }
    G.rings.spawn(_p.copy(player.feet).setY(0.1), { color: PAL.air.css, maxRadius: 4.0, life: 0.35 });
    G.sfx.play('whoosh', { vol: 0.85, pitch: 0.85 });
  } else {
    C.add(new Crescent(C, {
      elem: 'air', path: g.path, origin, fwd: _fwd, right: _right,
      S: 1.6 + pwr * 0.35, sweep: 0.11, speed: 25 + pwr * 4, range: 16 + pwr * 4,
      hitR: 1.05 + pwr * 0.2, dmg, knock: 14 + pwr * 5, lateral: g.dir * 0.45,
      up: g.type === T.RISING ? 6.5 : 1.5, grow: 0.9, size: 0.85,
    }));
    G.sfx.play('whoosh', { vol: 0.75, pitch: 1.1 });
  }
  cam.shake(Math.min(0.28, 0.06 + pwr * 0.05));
  G.input.rumble(0.25, Math.min(0.7, 0.25 + pwr * 0.15), 80);
}

function waterStrike(g, origin, pwr) {
  if (g.type === T.CIRCLE) {
    if (state.orbit.length < 3) {
      state.orbit.push({ kind: 'water', speed: 12 });
      G.sfx.play('splash', { vol: 0.65, pitch: 1.2 });
      G.hud.toast(`WATER ORB (${state.orbit.length}/3)`, '#5fc0ff');
    } else {
      C.radial(player.chest(_p), 4.5, 13, 12 * pwr, 2);
      C.cancelEnemyShots(player.chest(_p), 5.0);
      G.sfx.play('splash', { vol: 0.8, pitch: 0.9 });
    }
    return `ORBS ${state.orbit.length}/3`;
  }

  // If we hold an absorbed/conjured orb, launch it on push-type strokes!
  if (state.orbit.length > 0 && (g.type === T.THRUST || g.type === T.HOOK || g.type === T.RISING || g.type === T.SLAM)) {
    const orb = state.orbit.shift();
    const isSteam = orb.kind === 'fire';
    const spd = Math.max(22, orb.speed + 14 + pwr * 5);
    const dmg = (isSteam ? 32 : 17) * pwr;
    C.add(new Shot(C, {
      team: 'player', elem: isSteam ? 'steam' : 'water', pos: origin,
      vel: _fwd.clone().multiplyScalar(spd), r: isSteam ? 0.52 : 0.42,
      dmg, knock: 14 + pwr * 4, up: g.type === T.RISING ? 5 : 1.5, life: 2.5, splash: isSteam ? 3.2 : 2.0, big: isSteam,
    }));
    G.sfx.play('splash', { vol: 0.85, pitch: isSteam ? 1.4 : 1.0 });
    if (isSteam) G.hud.toast('STEAM RETURN!', '#9fdcff');
    cam.shake(0.25);
    G.input.rumble(0.55, 0.5, 110);
    return isSteam ? 'STEAM RETURN' : `ORB LAUNCH (${state.orbit.length} left)`;
  }

  // Regular water whip / wave
  if (g.type === T.SLAM) {
    C.add(new GroundWave(C, {
      elem: 'water', origin: player.feet, dir: _fwd, speed: 17, range: 14, width: 2.0,
      dmg: 11 * pwr, knock: 12, up: 3.5, size: 1.0,
    }));
  } else {
    C.add(new Crescent(C, {
      elem: 'water', path: g.path, origin, fwd: _fwd, right: _right,
      S: 1.35 + pwr * 0.25, sweep: 0.14, speed: 20 + pwr * 3, range: 14,
      hitR: 0.85, dmg: 10 * pwr, knock: 11 + pwr * 3, lateral: g.dir * 0.3,
      up: g.type === T.RISING ? 4.5 : 1.0, grow: 0.5, size: 0.7,
    }));
  }
  G.sfx.play('splash', { vol: 0.65, pitch: 1.0 });
  return `WATER WHIP`;
}

function earthStrike(g, origin, pwr, rooted) {
  const dmg = 16 * pwr;
  if (g.type === T.THRUST) {
    const spawn = player.feet.clone().addScaledVector(_fwd, 1.8).setY(1.2);
    C.add(new Shot(C, {
      team: 'player', elem: 'earth', mesh: 'column', emerge: 0.12,
      pos: spawn, vel: _fwd.clone().multiplyScalar(22 + pwr * 4),
      r: rooted ? 0.55 : 0.36, dmg: dmg * 1.4, knock: 16 + pwr * 4, up: 2.5, life: 2.2, splash: rooted ? 2.6 : 0,
    }));
    G.sfx.play('thud', { vol: 0.9, pitch: 0.75 });
  } else if (g.type === T.SLAM) {
    C.add(new GroundWave(C, {
      elem: 'earth', origin: player.feet, dir: _fwd, speed: 18, range: rooted ? 16 : 9,
      width: rooted ? 2.6 : 1.4, dmg: dmg * 1.25, knock: 14, up: rooted ? 7.5 : 3.5, spikes: true, size: rooted ? 1.4 : 0.8,
    }));
    if (rooted) C.radial(player.feet, 4.8, 16, dmg * 0.8, 5);
    G.rings.spawn(_p.copy(player.feet).setY(0.08), { color: PAL.earth.css, maxRadius: rooted ? 5.5 : 2.5, life: 0.45 });
    G.sfx.play('thud', { vol: 1.0, pitch: 0.55 });
  } else if (g.type === T.RISING) {
    const count = rooted ? 6 : 3;
    for (let i = 0; i < count; i++) {
      const sp = player.feet.clone().addScaledVector(_fwd, 2.2 + i * 1.9);
      C.add(new Spike(C, sp, (rooted ? 2.1 : 1.1) + i * 0.22, rooted ? 8.5 : 4, { dmg: dmg * 0.55, thick: rooted ? 1.25 : 0.85 }));
    }
    G.sfx.play('crack', { vol: 0.85, pitch: 0.7 });
  } else if (g.type === T.CIRCLE) {
    const n = rooted ? 8 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const sp = player.feet.clone().add(_v.set(Math.cos(a) * 2.4, 0, Math.sin(a) * 2.4));
      C.add(new Spike(C, sp, rooted ? 2.2 : 1.3, 5, { dmg: dmg * 0.6 }));
    }
    C.cancelEnemyShots(player.chest(_p), 3.6);
    G.sfx.play('thud', { vol: 0.85, pitch: 0.8 });
  } else {
    // HOOK -> slung boulder(s)
    const count = rooted ? 3 : 1;
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * 0.16;
      const d = _fwd.clone().addScaledVector(_right, off + g.dir * 0.08).normalize();
      C.add(new Shot(C, {
        team: 'player', elem: 'earth', mesh: 'rock', pos: origin.clone().addScaledVector(_right, off * 2),
        vel: d.multiplyScalar(20 + pwr * 4), r: rooted ? 0.45 : 0.32, dmg: dmg * 0.9, knock: 12 + pwr * 3, gravity: -9, life: 2.4,
      }));
    }
    G.sfx.play('crack', { vol: 0.75, pitch: 0.9 });
  }
  cam.shake(rooted ? 0.45 : 0.16);
  G.input.rumble(rooted ? 0.9 : 0.35, 0.5, rooted ? 180 : 90);
}

hand.onStroke = onStroke;

function triggerDodge(dir, spinBoost = 0) {
  if (state.dodgeCd > 0) return false;
  if (!player.grounded) {
    if (state.style === 'air' && state.pressure >= 0.22 && state.airSteps < 2) {
      state.pressure -= 0.22;
      state.airSteps++;
      player.body.vel.y = 6.5;
      G.hud.toast('AIR STEP', '#bfe8ff');
    } else {
      return false;
    }
  }
  state.dodgeDir.copy(dir).setY(0).normalize();
  state.dodgeT = 0.22;
  state.dodgeCd = 0.42;
  state.spin = Math.max(-1, Math.min(1, state.spin + spinBoost));
  if (state.dodgeDir.dot(_fwd) > 0.4) state.drive = Math.min(1, state.drive + 0.55);
  G.sfx.play('whoosh', { vol: 0.55, pitch: 1.25 });
  G.rings.spawn(_p.copy(player.feet).setY(0.1), { color: STYLES[state.style].color, maxRadius: 2.0, life: 0.25 });
  G.input.rumble(0.25, 0.35, 65);
  return true;
}

/* ---------------- Main Update ---------------- */
G.update = (dt, t) => {
  const I = G.input;

  // Style switching
  if (I.keyPressed('Digit1') || I.btnPressed(PAD.UP)) setStyle('fire');
  if (I.keyPressed('Digit2') || I.btnPressed(PAD.RIGHT)) setStyle('air');
  if (I.keyPressed('Digit3') || I.btnPressed(PAD.DOWN)) setStyle('water');
  if (I.keyPressed('Digit4') || I.btnPressed(PAD.LEFT)) setStyle('earth');
  if (I.keyPressed('Tab') || I.btnPressed(PAD.RS)) cycleLock();

  const tgt = currentTarget();
  cam.target = tgt ? tgt.base() : null;
  aimBasis(_fwd, _right);

  // Root & Guard
  const rootHeld = I.key('ControlLeft') || I.key('ControlRight') || I.btn(PAD.B);
  state.guarding = I.mouse.buttons[2] || I.pad.lt > 0.3;
  if (rootHeld && player.grounded) {
    state.rootK = Math.min(1, state.rootK + dt * 3.0);
  } else {
    state.rootK = Math.max(0, state.rootK - dt * 4.5);
  }

  // Movement & footwork
  const mv = I.moveVector();
  cam.moveDir(mv, _wish);
  if (player.grounded) state.airSteps = 0;

  if (state.dodgeCd > 0) state.dodgeCd -= dt;
  if (I.keyPressed('KeyQ') || I.btnPressed(PAD.LB)) triggerDodge(_v.copy(_right).negate(), -0.5);
  if (I.keyPressed('KeyE') || I.btnPressed(PAD.RB)) triggerDodge(_right, 0.5);
  if (I.keyPressed('Space') || I.btnPressed(PAD.A)) {
    if (_wish.lengthSq() > 0.08) triggerDodge(_wish, mv.x * 0.35);
    else if (!player.jump(9.5) && state.style === 'air' && state.pressure >= 0.22 && state.airSteps < 2) {
      triggerDodge(_fwd, 0);
    }
  }

  let speedMul = 1;
  if (state.dodgeT > 0) {
    state.dodgeT -= dt;
    _wish.copy(state.dodgeDir);
    speedMul = 2.65;
    if (Math.random() < 0.7) C.emit(state.style, _p.copy(player.feet).setY(0.35), 0.55, 0.7, 1);
  } else if (rootHeld) {
    _wish.set(0, 0, 0);
    speedMul = 0;
  } else if (state.guarding) {
    speedMul = 0.55;
  }

  // Free camera yaw if unlocked and strafing
  if (!tgt && Math.abs(mv.x) > 0.1 && I.activeDevice === 'kbm' && !hand.drawing) {
    cam.yaw -= mv.x * dt * 1.1;
  }

  player.update(dt, _wish, { faceMove: !tgt, speedMul });
  if (tgt) player.faceDir(_fwd);

  // Kinetic Momentum accumulation from footwork
  const latVel = player.vel.x * _right.x + player.vel.z * _right.z;
  const fwdVel = player.vel.x * _fwd.x + player.vel.z * _fwd.z;
  if (Math.abs(latVel) > 1.0) {
    state.spin = Math.max(-1, Math.min(1, state.spin + (latVel / 8) * dt * 1.15));
  } else {
    state.spin *= Math.max(0, 1 - dt * 1.1);
  }
  if (fwdVel > 1.2) {
    state.drive = Math.min(1, state.drive + (fwdVel / 8) * dt * 1.4);
  } else {
    state.drive = Math.max(0, state.drive - dt * 1.4);
  }

  // Flow idle decay
  state.flowIdle += dt;
  if (state.flowIdle > 2.4 && state.rootK < 0.5) {
    state.flow = Math.max(0, state.flow - dt * 0.28);
  }

  // Style passive updates
  state.tempo.since = Math.min(2.0, state.tempo.since + dt);
  state.tempo.flash = Math.max(0, state.tempo.flash - dt * 3.0);

  if (state.style === 'fire') {
    if (state.tempo.since > 1.8) state.heat = Math.max(0, state.heat - dt * 0.14);
    fireLoop.set(state.activeJet ? 0.75 : state.heat * 0.35, 0.7 + state.heat * 0.7);
    windLoop.set(0, 1);
  } else if (state.style === 'air') {
    const moving = Math.hypot(player.vel.x, player.vel.z) > 2.2;
    const handTurn = hand.turnAccum;
    hand.turnAccum = 0;
    const gain = (moving ? 0.22 * dt : 0) + Math.abs(state.spin) * 0.25 * dt + Math.min(0.3, handTurn * 0.18);
    if (gain > 0.001) state.pressure = Math.min(1, state.pressure + gain);
    else state.pressure = Math.max(0, state.pressure - dt * 0.28);
    windLoop.set(state.pressure * 0.5, 0.65 + state.pressure * 0.9);
    fireLoop.set(0, 1);
  } else {
    hand.turnAccum = 0;
    fireLoop.set(0, 1);
    windLoop.set(0, 1);
  }

  // Water Tai Chi absorb check (while Guarding)
  let prompt = '', promptColor = '#fff';
  if (state.style === 'water') {
    let incoming = null;
    for (const s of C.enemyShots) {
      if (!s.alive) continue;
      const d = s.pos.distanceTo(player.chest(_p));
      if (d < 4.8) { incoming = s; break; }
    }
    if (incoming) {
      if (state.guarding || hand.vy < -2.2) {
        const sp = incoming.vel.length();
        incoming.kill(C);
        if (state.orbit.length < 3) state.orbit.push({ kind: 'fire', speed: sp });
        state.flow = Math.min(1, state.flow + 0.35);
        state.pulse = true;
        state.absorbs++;
        G.hitStop = 0.06;
        G.sfx.play('splash', { vol: 0.9, pitch: 1.3 });
        G.rings.spawn(player.chest(_p), { color: '#5fc0ff', maxRadius: 2.8, life: 0.35 });
        G.hud.toast('ABSORBED! Strike to return', '#6bd0ff');
        G.input.rumble(0.6, 0.7, 130);
      } else {
        prompt = 'HOLD GUARD (RMB / LT) TO ABSORB!';
        promptColor = '#6bd0ff';
      }
    }
  } else if (state.style === 'fire' && state.heat >= 0.82 && state.tempo.since >= 0.7) {
    prompt = 'SLOW STRAIGHT ↑ THRUST FOR ⚡ LIGHTNING';
    promptColor = '#cfe6ff';
  }

  // Update hand-space gesture capture
  hand.update(I, false);

  // Arms follow hand-space position or recent strike pose
  if (state.armPoseT > 0) {
    state.armPoseT -= dt;
    player.setArmTarget('R', state.armTarget);
    player.setArmTarget('L', state.armTarget);
  } else if (state.guarding) {
    _p.copy(player.chest(_v)).addScaledVector(_fwd, 1.0);
    player.setArmTarget('L', _p); player.setArmTarget('R', _p);
  } else {
    _p.copy(player.chest(_v)).addScaledVector(_fwd, 1.4).addScaledVector(_right, hand.x * 1.1);
    _p.y += hand.y * 0.9;
    player.setArmTarget('R', _p);
    player.setArmTarget('L', null);
  }

  // Update Sparring Master & Combat entities
  master.update(dt, player.feet, player.vel);
  C.update(dt);

  // Visual rings & orbiting orbs
  if (tgt) {
    lockRing.visible = true;
    lockRing.position.set(tgt.base().x, 0.06, tgt.base().z);
    lockRing.rotation.z = t * 1.5;
  } else {
    lockRing.visible = false;
  }
  rootRing.position.set(player.feet.x, 0.05, player.feet.z);
  rootRing.material.opacity = state.rootK * 0.85;
  rootRing.scale.setScalar(0.8 + state.rootK * 0.45);
  syncOrbitMeshes(t);

  // HUD meters & status
  mFlow.set(state.flow); mFlow.label(`Flow ×${flowMult().toFixed(1)}`);
  if (state.style === 'fire') { mStyle.set(state.heat); mStyle.label(`Fire Heat ${(state.heat * 100).toFixed(0)}%`); }
  else if (state.style === 'air') { mStyle.set(state.pressure); mStyle.label(`Air Pressure ${(state.pressure * 100).toFixed(0)}%`); }
  else if (state.style === 'water') { mStyle.set(state.orbit.length / 3); mStyle.label(`Water Orbs ${state.orbit.length}/3`); }
  else { mStyle.set(state.rootK); mStyle.label(`Earth Root ${(state.rootK * 100).toFixed(0)}%`); }
  mMaster.set(master.hp / master.maxHp);
  mMaster.label(`Master R${master.round} · ${Math.ceil(master.hp)}/${master.maxHp}`);

  G.hud.setStatus(
    `<b style="color:${STYLES[state.style].color}">${STYLES[state.style].name}</b><br>` +
    `Last: <b>${state.lastLabel}</b><br>` +
    `<span style="opacity:.8">${state.lastDetail || STYLES[state.style].tip}</span>`
  );

  // Store prompt for lateUpdate HUD draw
  state._prompt = prompt; state._promptColor = promptColor;
};

G.lateUpdate = (dt, t) => {
  cam.update(dt, player.feet);
  G.engine.followShadow(player.feet);

  // Project player chest to screen for hand-circle anchor
  const chest = player.chest(_p).project(G.camera);
  const cx = Math.max(180, Math.min(window.innerWidth - 180, (chest.x * 0.5 + 0.5) * window.innerWidth));
  const cy = Math.max(180, Math.min(window.innerHeight - 150, (-chest.y * 0.5 + 0.5) * window.innerHeight));

  hud2d.draw({
    visible: !G.hud.paused,
    cx, cy,
    style: state.style,
    color: STYLES[state.style].color,
    drawing: hand.drawing,
    pts: hand.pts,
    trails: hand.trails,
    hand: { x: hand.x, y: hand.y },
    spin: state.spin,
    drive: state.drive,
    rootK: state.rootK,
    flowMult: flowMult(),
    pulse: state.pulse,
    tempo: state.tempo,
    pressure: state.pressure,
    orbit: state.orbit.map(o => o.kind),
    time: t,
    now: hand.now(),
    prompt: state._prompt,
    promptColor: state._promptColor,
  });
  state.pulse = false;
};

G.start();

// Expose test hooks for headless verification
window.__G = G;
window.__P4 = {
  hand, state, player, master, C, setStyle, cycleLock, shapePath,
  injectShape: (name, dur = 0.25, rt = 0) => hand.inject(shapePath(name), dur, false, rt),
};
