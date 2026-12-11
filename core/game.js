// One-call setup shared by every prototype.
//
//   import { bootstrap } from '../core/game.js';
//   const G = bootstrap({ title, tagline, concept, kbm, pad, pointerLock, crosshair, arenaRadius, props, dummies });
//   G has: THREE, engine, input, world, fx (additive particles), dust (alpha particles), rings, dummies, hud, sfx, scene, camera
//   G.update = (dt, t) => { ...game logic... };   // only called while not paused
//   G.start();
//
// Per-frame order: input.update -> hud.tick -> [G.update + world.step + vfx + dummies] -> render -> input.endFrame
import * as THREE from 'three';
import { createEngine } from './engine.js';
import { Input } from './input.js';
import { World } from './physics.js';
import { Particles, Rings } from './vfx.js';
import { Dummies, updateFloaters } from './actors.js';
import { createHUD } from './hud.js';
import { Sfx } from './audio.js';

export function bootstrap(o = {}) {
  const engine = createEngine({ arenaRadius: o.arenaRadius, props: o.props, background: o.background });
  const input = new Input(engine.canvas);
  const world = new World({ arenaRadius: engine.arenaRadius, boxes: engine.boxes, substeps: o.substeps ?? 2 });
  const fx = new Particles(engine.scene, { max: 6000, additive: true });            // fire, sparks, glows
  const dust = new Particles(engine.scene, { max: 4000, additive: false, soft: 1.0, renderOrder: 9 }); // dust, mist, debris
  const rings = new Rings(engine.scene);
  const dummies = o.dummies === false ? null : new Dummies(engine, world, typeof o.dummies === 'object' ? o.dummies : {});
  const hud = createHUD(input, o);
  const sfx = new Sfx();
  hud.onStart(() => sfx.resume());
  window.addEventListener('mousedown', () => sfx.resume());
  window.addEventListener('keydown', () => sfx.resume());

  const G = {
    THREE, engine, input, world, fx, dust, rings, dummies, hud, sfx,
    scene: engine.scene, camera: engine.camera,
    update: null,         // (dt, time) game logic, before physics step
    lateUpdate: null,     // (dt, time) after physics step (sync meshes, cameras)
    hitStop: 0,           // seconds of frozen simulation for impact feel (set G.hitStop = 0.05)
    start() { engine.start(); },
  };

  engine.onFrame((dt, t) => {
    input.update();
    hud.tick();
    if (!hud.paused) {
      let simDt = dt;
      if (G.hitStop > 0) { G.hitStop -= dt; simDt = dt * 0.05; }
      if (G.update) G.update(simDt, t);
      world.step(simDt);
      if (dummies) dummies.update(simDt); else updateFloaters(simDt, engine.camera);
      if (G.lateUpdate) G.lateUpdate(simDt, t);
      fx.update(simDt); dust.update(simDt); rings.update(simDt);
    }
    input.endFrame();
  });
  return G;
}
