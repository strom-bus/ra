import './style.css';
import { FormField } from './form.js';
import { Stage } from './stage.js';
import { FormView } from './formView.js';
import { createUI } from './ui.js';
import { createSync } from './sync.js';
import { SoundEngine } from './audio.js';
import { advanceLight } from './lights.js';

const MAX_SPEED = 0.6; // rad/s por eje con el deslizador al 100

const field = new FormField({ resolution: 64, extent: 0.85 });
const sound = new SoundEngine();
const undoStack = []; // ids de gestos, del más antiguo al más reciente
let outbox = [];      // eventos para la otra ventana, en orden: { add: grano } o { die: [ids] }
let lifeClock = 0;    // reloj del tiempo de vida (ms); se detiene en pausa
let lastLife = performance.now();

let lights = null;     // estado de las dos luces (lo fija la interfaz al arrancar)

// ── otra ventana (viewer.html)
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
    // capa elegida desde la otra ventana
    case 'level':
      setViewLevel(msg.level, false);
      break;
    // girar arrastrando en la otra ventana gira lo mismo aquí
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
  popup = window.open('./viewer.html', 'ra-forma', 'popup,width=760,height=760');
  ui.setPopoutOpen(Boolean(popup));
}
setInterval(() => {
  if (popup && popup.closed) {
    popup = null;
    ui.setPopoutOpen(false);
  }
}, 800);

// ── acciones
let paused = false;
// Capas de las vistas de la forma: 0 forma · 1 + pirámide y luces · 2 + trazos.
// S sube una capa, W baja una.
let viewLevel = 0;

function setViewLevel(level, broadcast = true) {
  viewLevel = Math.max(0, Math.min(2, level));
  formView.setLevel(viewLevel);
  if (broadcast) sync.post({ type: 'level', level: viewLevel });
}

// lo pendiente para la otra ventana sale antes de deshacer o borrar (mantiene el orden)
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
  // los gestos que ya se desprendieron del todo no cuentan
  let id = undoStack.pop();
  while (id !== undefined && !field.hasGesture(id)) id = undoStack.pop();
  if (id === undefined) return;
  stage.undo(id);
  field.removeGesture(id);
  flushOutbox();
  sync.post({ type: 'undo', gesture: id });
  sound.undo();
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

// Movimiento de las luces (órbita y arco). Se detiene con la pausa; la luz que se
// arrastra o cuyo deslizador se sostiene espera. Los deslizadores siguen a la luz.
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

// ── interfaz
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
  onPause: togglePause,
  onUndo: undo,
  onClear: clearAll,
  onPopout: openPopout,
});

// ── escena principal
const stage = new Stage({
  container: document.getElementById('stage'),
  canvas: document.getElementById('stage-canvas'),
  field,
  hooks: {
    onGestureStart: () => sound.enabled && sound.start(),
    onStrokeStart: (face, gesture) => sound.strokeStart(face, gesture),
    onStrokePoint: (face, point) => sound.strokePoint(face, point),
    onStrokeEnd: (face) => sound.strokeEnd(face),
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
syncSound();
sound.setLife(ui.initial.life);
sound.setBrush(ui.initial.brush);
sound.setVolume(ui.initial.volume);
sound.setFx(ui.initial.fx);

// el navegador solo deja arrancar el audio tras un gesto: el primero, en cualquier parte
window.addEventListener('pointerdown', () => sound.enabled && sound.start(), { once: true, capture: true });
setAxes(ui.initial.axes);

// ── vista de la forma (panel lateral): misma orientación que la pirámide
const formView = new FormView({
  container: document.getElementById('form-view'),
  canvas: document.getElementById('form-canvas'),
  field,
  getOrientation: () => stage.pyramid.group.quaternion,
  inkTextures: stage.pyramid.faces.map((f) => f.texture), // los mismos lienzos del escenario
  onDrag: {
    start: () => stage.setExternalDrag(true),
    move: (dx, dy) => stage.dragBy(dx, dy),
    end: () => stage.setExternalDrag(false),
  },
});
setLights(ui.initial.lights);

// si la ventana de la forma ya estaba abierta (p. ej. al recargar), la reinicia
sync.post({ type: 'state', splats: [], ...formState(), lights });

// ── teclado: sin animaciones, son acciones frecuentes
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

// Los pedazos que se desprenden en este cuadro, agrupados por trozo, para el sonido:
// cuántos granos, de qué cara y dónde están en la pantalla.
// coral: la cara de cada trozo que muere (sus ramas se sueltan después, con la misma clave)
const faceOfKey = new Map();

function deathPieces(killed) {
  const byKey = new Map();
  for (const sp of killed) {
    let pc = byKey.get(sp.chunkKey);
    if (!pc) byKey.set(sp.chunkKey, (pc = { n: 0, face: sp.face ?? 0, x: 0, y: 0, z: 0, r: 0, key: sp.chunkKey }));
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

// ── bucle
// violencia del trazo → zoom y sacudón: un trazo lento no mueve nada; uno rápido, del todo
const smoothIn = (v, a, b) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const zoomOf = (v) => smoothIn(v, 0.35, 0.9);
const kickOf = (v) => smoothIn(v, 0.3, 0.95);
let lastZoom = 0;
const lastNdc = { x: 0, y: 0 };
const strokeVel = { x: 0, y: 0 }; // px/s del trazo en la pantalla, suavizada
const lastKick = { x: 0, y: 0 };
let last = performance.now();
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); // el primer cuadro puede llegar con hora anterior
  last = now;
  const t = now / 1000;

  moveLights(dt);
  stage.update(dt, t, now);

  // tiempo de vida: los pedazos viejos se desprenden
  // en tiempo real (aunque el navegador vaya lento); un salto largo (pestaña oculta) cuenta poco
  if (!paused) lifeClock += Math.min(250, now - lastLife);
  lastLife = now;
  const killed = field.age(now, lifeClock);
  if (killed.length) {
    stage.fadeInk(killed, now, field.detachMs * 1.5);
    outbox.push({ die: killed.map((sp) => sp.id) });
    // el coral no: sus granos muertos no se ven caer; suenan sus ramas al soltarse (abajo)
    if (field.style === 'coral') for (const sp of killed) faceOfKey.set(sp.chunkKey, sp.face ?? 0);
    else sound.dust(deathPieces(killed), { detachMs: field.detachMs, dustMs: field.dustMs, breakMs: field.breakMs, style: field.style });
  }

  field.update(now);
  stage.emitDust(field, now);
  // coral: cada rama que se suelta suena en ese instante (ramitas: tenue; ramas: quiebre)
  const broken = stage.dust.takeEmitted();
  if (field.style === 'coral' && broken.length) {
    for (const br of broken) br.face = faceOfKey.get(br.key) ?? 0;
    sound.branches(broken);
    if (faceOfKey.size > 4000) faceOfKey.clear();
  }

  for (const m of [stage.formMaterial, formView.material]) {
    m.userData.uniforms.uTime.value = t;
    m.userData.uniforms.uPulse.value = sound.level;
  }

  formView.update(dt, t);
  stage.render();
  formView.render();

  sound.update(stage.faceStates, dt, {
    speeds: stage.rotationState().speeds,
    // solo cuenta la forma que se ve: granos que todavía no forman superficie no suenan
    mass: field.bounds.empty || field.triangles < 1 ? 0 : field.mass,
    branches: field.style === 'coral' ? field.coral.living : 0,
    particles: stage.dust.cloud(now),
  });
  // sacudón: la dirección del trazo en la pantalla (en píxeles) por su violencia
  const nd = stage.pointer.ndc;
  const W = stage.canvas.clientWidth || 1, H = stage.canvas.clientHeight || 1;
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

  // zoom a la forma mientras el trazo suena violento (también en la otra ventana)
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

  // giro compartido con la otra ventana
  sync.post({ type: 'rot', ...stage.rotationState() });

  if (outbox.length) {
    sync.post({ type: 'events', list: outbox });
    outbox = [];
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// acceso desde la consola para experimentar
window.ra = { field, stage, formView, sound };
