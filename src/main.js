import './style.css';
import { FormField } from './form.js';
import { Stage } from './stage.js';
import { FormView } from './formView.js';
import { createUI } from './ui.js';
import { createSync } from './sync.js';
import { SoundEngine } from './audio.js';
import { advanceLight } from './lights.js';

const MAX_SPEED = 0.6; // rad/s per axis with the slider at 100

const field = new FormField({ resolution: 64, extent: 0.85 });
const sound = new SoundEngine();
const undoStack = []; // gesture ids, oldest to newest
let outbox = [];      // events for the other window, in order: { add: splat } or { die: [ids] }
let lifeClock = 0;    // lifetime clock (ms); stops while paused
let lastLife = performance.now();

let lights = null;     // state of the two lights (the UI sets it at startup)

// ── the other window (viewer.html)
const formState = () => ({
  style: field.style,
  detail: field.detail,
  look: { ...field.look },
  life: field.lifetime,
  death: { ...field.death },
});
const sync = createSync((msg) => {
  switch (msg?.type) {
    case 'hello':
      sync.post({
        type: 'state',
        splats: field.snapshot(performance.now()),
        ink: stage.pyramid.snapshot(performance.now()),
        ...formState(),
        lights,
        level: viewLevel,
        zoom: lastZoom,
      });
      break;
    // layer chosen from the other window
    case 'level':
      setViewLevel(msg.level, false);
      break;
    // dragging to rotate in the other window rotates this one by the same amount
    case 'drag':
      if (msg.phase === 'start') stage.setExternalDrag(true);
      else if (msg.phase === 'move') stage.dragBy(msg.dx, msg.dy);
      else stage.setExternalDrag(false);
      break;
  }
});

let popup = null;
function openPopout() {
  if (popup && !popup.closed) {
    popup.focus();
    return;
  }
  popup = window.open('./viewer.html', 'ra-form', 'popup,width=760,height=760');
  ui.setPopoutOpen(Boolean(popup));
}
setInterval(() => {
  if (popup && popup.closed) {
    popup = null;
    ui.setPopoutOpen(false);
  }
}, 800);

// ── actions
let paused = false;
// Layers of the form views: 0 form · 1 + pyramid and lights · 2 + strokes.
// S goes up one layer, W goes down one.
let viewLevel = 0;

function setViewLevel(level, broadcast = true) {
  viewLevel = Math.max(0, Math.min(2, level));
  formView.setLevel(viewLevel);
  if (broadcast) sync.post({ type: 'level', level: viewLevel });
}

// pending events for the other window go out before an undo or a clear (this keeps the order)
function flushOutbox() {
  if (!outbox.length) return;
  sync.post({ type: 'events', list: outbox });
  outbox = [];
}

function togglePause() {
  paused = !paused;
  stage.setPaused(paused);
  ui.setPaused(paused);
}

function undo() {
  if (stage.mode === 'draw') return;
  // gestures that have already broken off completely do not count
  let id = undoStack.pop();
  while (id !== undefined && !field.hasGesture(id)) id = undoStack.pop();
  if (id === undefined) return;
  stage.undo(id);
  field.removeGesture(id);
  flushOutbox();
  sync.post({ type: 'undo', gesture: id });
}

function clearAll() {
  const now = performance.now();
  stage.clear(now);
  field.clear(now);
  undoStack.length = 0;
  flushOutbox();
  sync.post({ type: 'clear' });
  sound.clear();
}

function syncSound() {
  sound.setForm({ style: field.style, detail: field.detail, look: field.look });
}

function setStyle(style) {
  field.setStyle(style);
  syncSound();
  ui.setDetailValue(field.detailValue);
  sync.post({ type: 'form', ...formState() });
}

function setDetail(level) {
  field.setDetail(level);
  syncSound();
  ui.setDetailValue(field.detailValue);
  sync.post({ type: 'form', ...formState() });
}

function setLook(look) {
  field.setLook(look);
  syncSound();
  sync.post({ type: 'form', ...formState() });
}

function setLife(ms) {
  field.lifetime = ms;
  sound.setLife(ms);
  sync.post({ type: 'form', ...formState() });
}

function setDeath(d) {
  field.setDeath(d);
  sound.setDeath(d);
  sync.post({ type: 'form', ...formState() });
}

function setAxes(values) {
  const [x, y, z] = values.map((v) => (v / 100) * MAX_SPEED);
  stage.setAxisSpeeds(x, y, z);
}

function setLights(states) {
  lights = states;
  sound.setLights(states);
  stage.setLights(states);
  formView.setLights(states);
  sync.post({ type: 'lights', lights: states });
}

// Light movement (orbit and arc). It stops while paused; a light that is being dragged, or whose
// slider is being held, waits. The sliders follow the light.
const lightVDir = [1, 1];
function moveLights(dt) {
  if (paused || !lights) return;
  let moved = false;
  const next = lights.map((st, i) => {
    if (stage.draggingLight === i || ui.isHoldingLight(i)) return st;
    const step = advanceLight(st, lightVDir[i], dt);
    if (!step) return st;
    lightVDir[i] = step.vdir;
    moved = true;
    ui.setLightPosition(i, step.az, step.el);
    return { ...st, az: step.az, el: step.el };
  });
  if (moved) setLights(next);
}

// ── UI
const ui = createUI({
  onStyle: setStyle,
  onDetail: setDetail,
  onLook: setLook,
  onAxes: setAxes,
  onLights: setLights,
  onBrush: (px) => {
    stage.setBrush(px);
    sound.setBrush(px);
  },
  onLife: setLife,
  onDeath: setDeath,
  onSound: (on) => {
    sound.setEnabled(on);
    if (on) sound.start();
  },
  onVolume: (v) => sound.setVolume(v),
  onFx: (p) => sound.setFx(p),
  onBreath: (on) => {
    breathOn = on;
  },
  onPause: togglePause,
  onUndo: undo,
  onClear: clearAll,
  onPopout: openPopout,
});

// ── main scene
const stage = new Stage({
  container: document.getElementById('stage'),
  canvas: document.getElementById('stage-canvas'),
  field,
  hooks: {
    onGestureStart: () => sound.enabled && sound.start(),
    onStrokeStart: (face) => sound.strokeStart(face),
    onStrokePoint: (face, point) => sound.strokePoint(face, point),
    onStrokeEnd: () => sound.strokeEnd(),
    onSplat: ({ id, x, y, z, r, s, gesture, delay, seed, face }) =>
      outbox.push({ add: { id, x, y, z, r, s, gesture, delay, seed, face } }),
    onGestureEnd: (id) => {
      undoStack.push(id);
      ui.markDrawn();
    },
    onInk: (e) => outbox.push(e),
    onLightDragStart: (i) => ui.showLight(i),
    onLightDrag: (i, az, el) => {
      ui.setLightPosition(i, az, el);
      setLights(ui.readLights());
    },
  },
});
field.setStyle(ui.initial.style);
field.setDetail(ui.initial.detail);
field.setLook(ui.initial.look);
field.lifetime = ui.initial.life;
field.setDeath(ui.initial.death);
sound.setDeath(ui.initial.death);
ui.setDetailValue(field.detailValue);
stage.setBrush(ui.initial.brush);
setAxes(ui.initial.axes);
syncSound();
sound.setLife(ui.initial.life);
sound.setBrush(ui.initial.brush);
sound.setVolume(ui.initial.volume);
sound.setFx(ui.initial.fx);

// the browser only lets audio start after a user gesture: the first one, anywhere on the page
window.addEventListener('pointerdown', () => sound.enabled && sound.start(), { once: true, capture: true });

// ── form view (side panel): same orientation as the pyramid
const formView = new FormView({
  container: document.getElementById('form-view'),
  canvas: document.getElementById('form-canvas'),
  field,
  getOrientation: () => stage.pyramid.group.quaternion,
  inkTextures: stage.pyramid.faces.map((f) => f.texture), // the same canvases as the stage
  onDrag: {
    start: () => stage.setExternalDrag(true),
    move: (dx, dy) => stage.dragBy(dx, dy),
    end: () => stage.setExternalDrag(false),
  },
});
setLights(ui.initial.lights);

// if the form window was already open (e.g. after a reload), this resets it
sync.post({ type: 'state', splats: [], ...formState(), lights });

// ── keyboard: no animations, these are frequent actions
window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    e.preventDefault();
    undo();
  } else if (e.code === 'Space' && tag !== 'BUTTON' && tag !== 'INPUT') {
    e.preventDefault();
    togglePause();
  } else if ((e.code === 'KeyS' || e.code === 'KeyW') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
    setViewLevel(viewLevel + (e.code === 'KeyS' ? 1 : -1));
  }
});

// ── death, for the sound
// coral: the face of each chunk that dies (its branches break off later, under the same key)
const faceOfKey = new Map();

// The splats that break off in this frame, grouped by chunk: how many there are, which face
// they belong to and where they are on screen.
function deathPieces(killed) {
  const byKey = new Map();
  for (const sp of killed) {
    let pc = byKey.get(sp.chunkKey);
    if (!pc) {
      pc = { n: 0, face: sp.face ?? 0, x: 0, y: 0, z: 0, r: 0, key: sp.chunkKey };
      byKey.set(sp.chunkKey, pc);
    }
    pc.n++;
    pc.x += sp.x;
    pc.y += sp.y;
    pc.z += sp.z;
    pc.r += sp.r;
  }
  const pieces = [];
  for (const pc of byKey.values()) {
    const s = stage.screenOf(pc.x / pc.n, pc.y / pc.n, pc.z / pc.n);
    pieces.push({ n: pc.n, face: pc.face, x: s.x, y: s.y, r: pc.r / pc.n, key: pc.key });
  }
  return pieces;
}

// ── loop
// stroke violence → zoom and kick: a slow stroke moves nothing; a fast one moves them fully
const smoothIn = (v, a, b) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const zoomOf = (v) => smoothIn(v, 0.35, 0.9);
const kickOf = (v) => smoothIn(v, 0.3, 0.95);
let lastZoom = 0;
// breathing of the organic surface: on or off (the "respiración" button), eased
let breathOn = true;
let breath = 1;
const lastNdc = { x: 0, y: 0 };
const strokeVel = { x: 0, y: 0 }; // stroke velocity on screen in px/s, smoothed
const lastKick = { x: 0, y: 0 };
let last = performance.now();
function frame(now) {
  // the first frame can arrive with an earlier timestamp
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  const t = now / 1000;

  moveLights(dt);
  stage.update(dt, t, now);

  // lifetime: old chunks break off. It runs in real time even when the browser is slow; a
  // long jump (hidden tab) counts for little
  if (!paused) lifeClock += Math.min(250, now - lastLife);
  lastLife = now;
  const killed = field.age(now, lifeClock);
  if (killed.length) {
    stage.fadeInk(killed, now, field.detachMs * 1.5);
    outbox.push({ die: killed.map((sp) => sp.id) });
    // not coral: its dead splats are not seen falling; its branches sound as they break off (below)
    if (field.style === 'coral') {
      for (const sp of killed) faceOfKey.set(sp.chunkKey, sp.face ?? 0);
    } else {
      const { dustMs, breakMs, style } = field;
      sound.dust(deathPieces(killed), { dustMs, breakMs, style });
    }
  }

  field.update(now);
  stage.emitDust(field, now);
  // coral: each branch that breaks off sounds at that instant (twigs: faint; branches: snap)
  const broken = stage.dust.takeEmitted();
  if (field.style === 'coral' && broken.length) {
    for (const br of broken) br.face = faceOfKey.get(br.key) ?? 0;
    sound.branches(broken);
    if (faceOfKey.size > 4000) faceOfKey.clear();
  }

  // breathing: the organic surface moves with the sound level, the same in every view
  breath += ((breathOn ? 1 : 0) - breath) * (1 - Math.exp(-dt / 0.15));
  const uniforms = stage.formMaterial.userData.uniforms;
  uniforms.uTime.value = t;
  uniforms.uPulse.value = sound.level;
  uniforms.uBreath.value = breath;
  formView.setBreath(sound.level, breath);

  formView.update(dt, t);
  stage.render();
  formView.render();

  sound.update(stage.faceStates, dt, {
    speeds: stage.rotationState().speeds,
    // only the visible form counts: splats that do not form a surface yet make no sound
    mass: field.bounds.empty || field.triangles < 1 ? 0 : field.mass,
    branches: field.style === 'coral' ? field.coral.living : 0,
    particles: stage.dust.cloud(now),
  });

  // kick: the direction of the stroke on screen (in pixels) times its violence
  const nd = stage.pointer.ndc;
  const W = stage.canvas.clientWidth || 1;
  const H = stage.canvas.clientHeight || 1;
  if (stage.mode === 'draw' && dt > 0) {
    const k = 1 - Math.exp(-dt / 0.04);
    strokeVel.x += (((nd.x - lastNdc.x) * W) / dt - strokeVel.x) * k;
    strokeVel.y += (((nd.y - lastNdc.y) * H) / dt - strokeVel.y) * k;
  } else {
    strokeVel.x = strokeVel.y = 0;
  }
  lastNdc.x = nd.x;
  lastNdc.y = nd.y;
  const vel = Math.hypot(strokeVel.x, strokeVel.y);
  const kv = vel > 1 ? kickOf(sound.strokeV) / vel : 0;
  const kx = Math.round(strokeVel.x * kv * 20) / 20;
  const ky = Math.round(strokeVel.y * kv * 20) / 20;
  if (kx !== lastKick.x || ky !== lastKick.y) {
    lastKick.x = kx;
    lastKick.y = ky;
    formView.setKick(kx, ky);
    sync.post({ type: 'kick', x: kx, y: ky });
  }

  // zoom in on the form while the stroke sounds violent (in the other window too)
  const zoom = Math.round(zoomOf(sound.violence) * 20) / 20;
  if (zoom !== lastZoom) {
    lastZoom = zoom;
    formView.setZoom(zoom);
    sync.post({ type: 'zoom', k: zoom });
  }

  ui.update(stage.faceStates, {
    points: field.count,
    triangles: field.triangles,
    empty: field.bounds.empty && field.pending.length === 0,
    notes: sound.faceNotes,
    levels: sound.faceLevels,
    tune: sound.fxTune,
  });

  // rotation shared with the other window
  sync.post({ type: 'rot', ...stage.rotationState(), pulse: sound.level, breath });

  flushOutbox();

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// console access for experimenting
window.ra = { field, stage, formView, sound };
