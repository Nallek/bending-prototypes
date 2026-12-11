// DOM HUD: title card / start overlay, live control legend (swaps KBM <-> gamepad), meters, toasts.
import { PAD } from './input.js';

/**
 * createHUD(input, {
 *   title, tagline, concept (html string shown on the start card),
 *   kbm: [[keys, description], ...], pad: [[buttons, description], ...],
 *   pointerLock: bool (request pointer lock on start/click),
 *   crosshair: bool,
 * })
 * returns { started, paused, setStatus(html), meter(label, color) -> {set(v01), label(t)}, toast(text, color), onStart(fn) }
 */
export function createHUD(input, o) {
  const root = document.createElement('div');
  root.id = 'hud';
  root.innerHTML = `
    <a class="hub-link" href="../index.html">← All prototypes</a>
    <div class="device-badge"></div>
    <div class="legend">
      <div class="legend-title">${o.title}</div>
      <div class="legend-body"></div>
      <div class="legend-foot">H / View button: toggle help</div>
    </div>
    <div class="meters"></div>
    <div class="status"></div>
    <div class="toasts"></div>
    ${o.crosshair ? '<div class="crosshair"></div>' : ''}
    <div class="overlay">
      <div class="card">
        <div class="card-kicker">Bending Control Prototype</div>
        <h1>${o.title}</h1>
        <div class="tagline">${o.tagline || ''}</div>
        <div class="concept">${o.concept || ''}</div>
        <div class="start-hint">Click to start &nbsp;·&nbsp; or press <b>A</b> / <b>Start</b> on a gamepad</div>
        <div class="sub-hint">${o.pointerLock ? 'Mouse is captured while playing — press Esc to release.' : ''}</div>
      </div>
    </div>`;
  document.body.appendChild(root);

  const legendBody = root.querySelector('.legend-body');
  const legend = root.querySelector('.legend');
  const badge = root.querySelector('.device-badge');
  const overlay = root.querySelector('.overlay');
  const statusEl = root.querySelector('.status');
  const metersEl = root.querySelector('.meters');
  const toastsEl = root.querySelector('.toasts');
  const startFns = [];

  const state = {
    started: false,
    paused: true,
    onStart(fn) { startFns.push(fn); },
    setStatus(html) { if (statusEl._last !== html) { statusEl.innerHTML = html; statusEl._last = html; } },
    meter(label, color = '#7fd3ff') {
      const m = document.createElement('div');
      m.className = 'meter';
      m.innerHTML = `<div class="meter-label">${label}</div><div class="meter-track"><div class="meter-fill" style="background:${color}"></div></div>`;
      metersEl.appendChild(m);
      const fill = m.querySelector('.meter-fill'), lab = m.querySelector('.meter-label');
      return {
        set(v) { fill.style.width = (Math.max(0, Math.min(1, v)) * 100).toFixed(1) + '%'; },
        label(t) { lab.textContent = t; },
        color(c) { fill.style.background = c; },
        el: m,
      };
    },
    toast(text, color = '#fff') {
      const t = document.createElement('div');
      t.className = 'toast'; t.textContent = text; t.style.color = color;
      toastsEl.appendChild(t);
      setTimeout(() => t.classList.add('out'), 900);
      setTimeout(() => t.remove(), 1400);
      while (toastsEl.children.length > 4) toastsEl.firstChild.remove();
    },
    setControls(kbm, pad) { o.kbm = kbm; o.pad = pad; renderLegend(); },
  };

  function renderLegend() {
    const rows = input.activeDevice === 'pad' ? o.pad : o.kbm;
    legendBody.innerHTML = rows.map(([k, d]) => `<div class="row"><span class="keys">${k.split('+').map(s => `<kbd>${s.trim()}</kbd>`).join('+')}</span><span class="desc">${d}</span></div>`).join('');
    badge.textContent = input.activeDevice === 'pad' ? '🎮 Gamepad' : '⌨️ Mouse + Keyboard';
  }
  renderLegend();
  input.onDeviceChange(renderLegend);

  function start() {
    if (o.pointerLock && input.activeDevice === 'kbm') input.requestPointerLock();
    overlay.classList.add('hidden');
    state.paused = false;
    if (!state.started) { state.started = true; for (const fn of startFns) fn(); }
    input.el.focus();
  }
  function pause() {
    overlay.classList.remove('hidden');
    overlay.querySelector('.start-hint').innerHTML = 'Paused — click to resume &nbsp;·&nbsp; or press <b>A</b> / <b>Start</b>';
    state.paused = true;
  }
  overlay.addEventListener('mousedown', (e) => { e.preventDefault(); start(); });
  input.el.addEventListener('mousedown', () => {
    if (!state.paused && o.pointerLock && !input.pointerLocked) input.requestPointerLock();
  });
  document.addEventListener('pointerlockchange', () => {
    if (o.pointerLock && !document.pointerLockElement && state.started && !state.paused && input.activeDevice === 'kbm') pause();
  });

  // per-frame hook (call from game loop BEFORE game logic): handles pad start/pause and help toggle
  state.tick = () => {
    if (state.paused) {
      if (input.btnPressed(PAD.A) || input.btnPressed(PAD.START)) start();
    } else if (input.btnPressed(PAD.START)) {
      pause();
    }
    if (input.keyPressed('KeyH') || input.btnPressed(PAD.BACK)) legend.classList.toggle('collapsed');
  };
  return state;
}
